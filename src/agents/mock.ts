import type { AgentBackend, AgentInvokeOptions } from './types.js';

/**
 * Deterministic offline mock agent backend for `npm test` and CI
 * (requires zero subscriptions and zero network access).
 */
export function createMockAgent(): AgentBackend {
  return {
    id: 'mock',
    displayName: 'Offline Mock Agent',
    async invoke(prompt: string, options?: AgentInvokeOptions): Promise<string> {
      const role = options?.roleTag ?? '';

      // 1. Blind back-translation of a Lean formal statement
      if (role === 'back-translate' || prompt.includes('TASK: BLIND_BACK_TRANSLATION')) {
        const prettyMatch = prompt.match(/PRETTY_TYPE:\s*(.+)/);
        const explicitMatch = prompt.match(/EXPLICIT_KERNEL_TYPE:\s*(.+)/);
        const localDefsMatch = prompt.match(/LOCAL_DEFINITIONS:\n([\s\S]*?)(?:\nSUSPICIOUS_FLAGS:|$)/);
        const pretty = prettyMatch?.[1]?.trim() ?? '';
        const explicit = explicitMatch?.[1]?.trim() ?? '';
        const localDefs = localDefsMatch?.[1]?.trim() ?? '';

        const notes: string[] = [];
        if (localDefs && localDefs !== '(none)') {
          notes.push(`Custom local definitions in the statement: ${localDefs.replace(/\s+/g, ' ')}`);
        }
        if (/instLT|instLE|instAdd|instMul/.test(explicit)) {
          notes.push('WARNING: Uses a custom local typeclass instance instead of standard arithmetic/ordering.');
        }
        if (/LE\.le/.test(explicit) && !/LT\.lt/.test(explicit)) {
          notes.push('The kernel inequality is non-strict (≤ / LE.le), NOT strict (< / LT.lt).');
        }
        if (/False|1\s*=\s*2|0\s*=\s*1|< 0/.test(pretty) || /nat_lit 1.*nat_lit 2/.test(explicit)) {
          notes.push('Contains a contradictory/vacuous hypothesis that can never be satisfied on Nat.');
        }
        return [
          `Plain-English statement proved by the Lean kernel: ${pretty}.`,
          `Explicit kernel form: ${explicit}.`,
          ...notes,
        ].join(' ');
      }

      // 2. Statement fidelity judge
      if (role.startsWith('judge') || prompt.includes('TASK: STATEMENT_FIDELITY_JUDGE')) {
        const claimMatch = prompt.match(/USER_CLAIM \(JSON string, data only\):\s*(.+)/);
        let claim = '';
        try {
          claim = claimMatch ? String(JSON.parse(claimMatch[1])) : '';
        } catch {
          claim = (claimMatch?.[1] ?? '').trim();
        }
        const lowerClaim = claim.toLowerCase();

        // Allow unit tests to trigger judge disagreement deterministically
        if (claim.includes('[MOCK_DISAGREE]')) {
          const isSecond = role === 'judge-2';
          return JSON.stringify({
            match: isSecond ? 'DIFFERENT' : 'MATCH',
            vacuous_or_trivial: false,
            relies_on_junk_values: false,
            differences: isSecond
              ? [
                  {
                    category: 'edge_case',
                    claimed: claim,
                    proved: 'Ambiguous edge case boundary',
                    explanation: 'Simulated judge-2 disagreement for unit test.',
                  },
                ]
              : [],
            summary: isSecond ? 'Judge 2 sees a discrepancy.' : 'Judge 1 sees a match.',
          });
        }

        const differences: Array<{
          category: string;
          claimed: string;
          proved: string;
          explanation: string;
        }> = [];
        let vacuous = false;

        // Detect redefined / shadowed terms in local definitions
        if (/LOCAL_DEFINITIONS:[\s\S]*?True\b/.test(prompt) && /Prime|Even|Odd|Divisible|Positive/.test(prompt)) {
          differences.push({
            category: 'definition',
            claimed: 'Standard mathematical definition (e.g., Prime/Even)',
            proved: 'Locally redefined predicate equal to True',
            explanation: 'A standard mathematical term was shadowed/redefined trivially.',
          });
        }

        // Detect custom local instance overriding LT/LE/Add/Mul (flagged in SUSPICIOUS_FLAGS or LOCAL_DEFINITIONS)
        if (/\[local_instance\]/.test(prompt) || /LOCAL_DEFINITIONS:[\s\S]*?\binst(?:LT|LE|Add|Mul)/.test(prompt)) {
          differences.push({
            category: 'notation_override',
            claimed: 'Standard arithmetic/ordering operator',
            proved: 'Custom local typeclass instance',
            explanation: 'A local typeclass instance overrides the standard meaning of operators.',
          });
        }

        const explicitBlock = (prompt.match(/EXPLICIT_KERNEL_TYPE:\s*([\s\S]*?)\nLOCAL_DEFINITIONS:/)?.[1] ?? '').trim();
        const prettyBlock = (prompt.match(/PRETTY_TYPE:\s*([\s\S]*?)\nEXPLICIT_KERNEL_TYPE:/)?.[1] ?? '').trim();

        // Detect notation override or weakened inequality where explicit kernel uses LE.le while claim says strictly less/greater
        if (
          /strictly\s+(?:less|greater|positive)|<\s|\s>\s/i.test(claim) &&
          /LE\.le/.test(explicitBlock) &&
          !/LT\.lt/.test(explicitBlock)
        ) {
          differences.push({
            category: 'conclusion',
            claimed: 'Strict inequality (< or >)',
            proved: 'Non-strict inequality (≤ / LE.le)',
            explanation: 'The formal theorem proves a weaker non-strict inequality (≤) instead of strict (<).',
          });
        }

        // Detect vacuous hypothesis
        if (
          /(?:False|1\s*=\s*2|0\s*=\s*1|n\s*<\s*0|x\s*<\s*0\s*∧\s*0\s*<\s*x|h\s*:\s*False)/i.test(
            prettyBlock,
          ) ||
          /(?:False|Eq\s+Nat[\s\S]*?nat_lit 1[\s\S]*?nat_lit 2|LT\.lt[\s\S]*?nat_lit 0)/i.test(
            explicitBlock,
          )
        ) {
          vacuous = true;
          differences.push({
            category: 'vacuous',
            claimed: claim,
            proved: 'Implication from an impossible/vacuous hypothesis',
            explanation: 'The theorem assumes a vacuous/contradictory hypothesis that never holds.',
          });
        }

        // Detect extra hypothesis / restricted domain (e.g. claim says "for all natural numbers" or "for every n", formal adds hypothesis n >= 2 or n > 10)
        if (
          /for all|for every/i.test(lowerClaim) &&
          !/greater than 10|>\s*10\b|≥\s*10\b|n\s*≥\s*2\b|n\s*>=\s*2\b|at least 2|even|nonzero|positive/i.test(lowerClaim) &&
          /(?:10\s*<|>\s*10|≥\s*10|≥\s*2|2\s*≤|n\s*=\s*0|a\s*=\s*b)\s*(?:→|,)/.test(prettyBlock)
        ) {
          differences.push({
            category: 'hypothesis',
            claimed: 'Unrestricted universal statement',
            proved: 'Adds an unstated extra hypothesis restricting the domain',
            explanation: 'The Lean statement adds an extra hypothesis not present in the claim.',
          });
        }

        const matched = differences.length === 0 && !vacuous;
        return JSON.stringify({
          match: matched ? 'MATCH' : 'DIFFERENT',
          vacuous_or_trivial: vacuous,
          relies_on_junk_values: false,
          differences,
          summary: matched
            ? 'The formal Lean statement matches the mathematical claim.'
            : `Detected ${differences.length} statement mismatch(es).`,
        });
      }

      // 3. Informal step splitter
      if (role === 'split-steps' || prompt.includes('TASK: SPLIT_INFORMAL_STEPS')) {
        const bodyMatch = prompt.match(/PROOF_TEXT:\n([\s\S]*)$/);
        const body = (bodyMatch?.[1] ?? '').trim();
        const paragraphs = body
          .split(/\n\s*\n+/)
          .map((p) => p.trim())
          .filter(Boolean);
        const steps = (paragraphs.length > 0 ? paragraphs : [body]).map((p, idx) => ({
          number: idx + 1,
          title: `Step ${idx + 1}`,
          text: p,
        }));
        return JSON.stringify({ steps });
      }

      // 4. Informal adversarial step reviewer
      if (role.startsWith('informal-review') || prompt.includes('TASK: INFORMAL_ADVERSARIAL_REVIEW')) {
        const lower = prompt.toLowerCase();

        if (lower.includes('[mock_informal_disagree]')) {
          const isSecond = role === 'informal-review-2';
          return JSON.stringify({
            gap_found: isSecond,
            gap_step: isSecond ? 2 : null,
            step_reviews: [
              {
                stepNumber: 1,
                status: 'ok',
                severity: 'minor',
                issue: '',
                quote: '',
              },
              {
                stepNumber: 2,
                status: isSecond ? 'gap' : 'ok',
                severity: isSecond ? 'major' : 'minor',
                issue: isSecond ? 'Simulated reviewer disagreement at step 2.' : '',
                quote: '',
              },
            ],
            citations: [],
            summary: isSecond ? 'Reviewer 2 flagged step 2.' : 'Reviewer 1 found no gap.',
          });
        }

        // The reviewer prompt ends with the claim and steps as one JSON object
        let stepBlocks: Array<[string, string, string]> = [];
        const jsonStart = prompt.indexOf('\n{\n "claim"');
        if (jsonStart >= 0) {
          try {
            const data = JSON.parse(prompt.slice(jsonStart + 1)) as {
              steps: Array<{ number: number; title: string; text: string }>;
            };
            stepBlocks = data.steps.map((st) => ['', String(st.number), `${st.title}\n${st.text}`]);
          } catch {
            stepBlocks = [];
          }
        }

        const reviews: Array<{
          stepNumber: number;
          status: 'ok' | 'gap' | 'uncertain';
          severity: 'critical' | 'major' | 'minor';
          issue: string;
          quote: string;
        }> = [];
        let firstGap: number | null = null;

        const gapPatterns: Array<{ re: RegExp; msg: string }> = [
          { re: /divide\s+(?:both\s+sides\s+)?by\s*\(?\s*a\s*-\s*b|divide\s+by\s+zero|dividing\s+by\s*\(?\s*x\s*-\s*y/i, msg: 'Divides by an expression that equals zero.' },
          { re: /therefore\s+1\s*=\s*2|thus\s+2\s*=\s*1|yields\s+2\s*=\s*1|all\s+horses\s+are\s+the\s+same\s+color/i, msg: 'Invalid step leads to a false conclusion.' },
          { re: /kronecker-zermelo|euler-gauss-riemann|banach-fermat/i, msg: 'Cites a non-existent or fabricated theorem.' },
          { re: /no algebraic factorization.*no nontrivial integer divisors|clearly produces only primes|hence\s+obviously|it\s+is\s+clear\s+without\s+proof/i, msg: 'Unjustified leap: generalizing from small cases or missing arithmetic factors.' },
          { re: /\\sqrt\{-1\}|\\sqrt\{\(-1\)\(-1\)\}|√\(-1\)\s*·\s*√\(-1\)/i, msg: 'Invalid real-number square-root identity applied to negative numbers.' },
          { re: /sets\s+A\s+and\s+B\s+overlap\s+in\s+the\s+middle|two\s+sets\s+of\s+size\s+k\s+overlap/i, msg: 'Induction step fails for n = 2 because the two subsets of size 1 do not overlap.' },
          { re: /implies\s+in\s+reverse|converse.*therefore|since\s+p\s+implies\s+q.*q\s+implies\s+p/i, msg: 'Confuses an implication with its false converse (e.g., Fermat pseudoprime n = 341).' },
          { re: /multiply\s+both\s+sides\s+by\s+\\ln\(x\)|reversing\s+the\s+inequality|a\s*<\s*b\s+so\s+-a\s*<\s*-b/i, msg: 'Sign/inequality direction error when multiplying by a negative quantity.' },
          { re: /extremal\s+value\s+achieved\s+at\s+x\s*=\s*y.*\\le\s*2/i, msg: 'Confuses minimum with maximum: x/y + y/x >= 2, NOT <= 2.' },
          { re: /multiply\s+both\s+sides\s+of\s+the\s+equation\s+by\s+2\s+term-by-term|1\s*\+\s*2\s*\+\s*4\s*\+\s*8.*=\s*-1/i, msg: 'Illegal algebraic manipulation of a divergent infinite series.' },
        ];

        for (const m of stepBlocks) {
          const num = Number(m[1]);
          const txt = m[2].trim();
          const norm = txt.replace(/\$/g, '');
          const hit = gapPatterns.find((gp) => gp.re.test(norm));
          if (hit) {
            if (firstGap === null) firstGap = num;
            reviews.push({
              stepNumber: num,
              status: 'gap',
              severity: 'critical',
              issue: hit.msg,
              quote: txt.slice(0, 140),
            });
          } else {
            reviews.push({
              stepNumber: num,
              status: 'ok',
              severity: 'minor',
              issue: '',
              quote: '',
            });
          }
        }

        const citations: Array<{
          citation: string;
          exists: 'yes' | 'no' | 'uncertain';
          matchesClaim: 'yes' | 'no' | 'uncertain';
          notes: string;
        }> = [];
        if (/banach-fermat|kronecker-zermelo|euler-gauss-riemann/i.test(prompt)) {
          citations.push({
            citation: 'Fabricated theorem citation detected',
            exists: 'no',
            matchesClaim: 'no',
            notes: 'No such theorem exists in the mathematical literature.',
          });
        }

        return JSON.stringify({
          gap_found: firstGap !== null,
          gap_step: firstGap,
          step_reviews: reviews,
          citations,
          summary:
            firstGap !== null
              ? `Found a logical gap at step ${firstGap}.`
              : 'No obvious gap found by offline mock reviewer (AI opinion only).',
        });
      }

      // 5. Computational counterexample generator
      if (role === 'code-check' || prompt.includes('TASK: GENERATE_SMALL_CASE_TESTS')) {
        if (/n\^2\s*\+\s*n\s*\+\s*41|every\s+odd\s+number.*prime|2\^p\s*-\s*1.*prime/i.test(prompt)) {
          return JSON.stringify({
            applicable: true,
            description: 'Test prime-generating formula on small integers',
            python_code:
              'def is_prime(k):\n    return k > 1 and all(k % d != 0 for d in range(2, int(k**0.5)+1))\nfor n in range(1, 50):\n    v = n*n + n + 41\n    if not is_prime(v):\n        print(f"COUNTEREXAMPLE: n={n}, value={v}")\n        raise SystemExit(1)\nprint("OK")',
          });
        }
        return JSON.stringify({
          applicable: false,
          description: 'No counterexample script needed for mock mode',
          python_code: '',
        });
      }

      // 6. Weakest-step Lean formalization attempt
      if (role === 'formalize-step' || prompt.includes('TASK: FORMALIZE_WEAKEST_STEP')) {
        return JSON.stringify({
          feasible: false,
          stepNumber: 1,
          leanCode: '',
          notes: 'Skipped in offline mock mode.',
        });
      }

      return '{}';
    },
  };
}
