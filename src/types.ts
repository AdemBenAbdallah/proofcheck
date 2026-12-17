export type Verdict =
  | 'VERIFIED'
  | 'PROVES SOMETHING ELSE'
  | 'NOT A PROOF'
  | 'INFORMAL: NO GAP FOUND'
  | `INFORMAL: GAP AT STEP ${number}`
  | 'NEEDS EXPERT';

export type ProofKind = 'lean-file' | 'lean-project' | 'informal';

export type AgentId = 'claude' | 'codex' | 'gemini' | 'opencode' | 'mock';

export const ALLOWED_AXIOMS = [
  'propext',
  'Classical.choice',
  'Quot.sound',
] as const;

export type EvidenceSeverity = 'error' | 'warning' | 'info';

export interface EvidenceItem {
  category:
    | 'build'
    | 'sorry'
    | 'axiom'
    | 'trusted_code'
    | 'metaprogramming'
    | 'local_instance'
    | 'shadowed_def'
    | 'kernel_replay'
    | 'reference_diff'
    | 'statement_diff'
    | 'informal_gap'
    | 'citation'
    | 'computation'
    | 'formalization';
  severity: EvidenceSeverity;
  source: 'machine' | 'ai';
  message: string;
  file?: string;
  line?: number;
  snippet?: string;
  details?: string;
}

export interface LocalDefinitionInfo {
  name: string;
  kind: string;
  type: string;
  value?: string;
  explicitValue?: string;
  file?: string;
  line?: number;
  shadowsStandard?: boolean;
  /** This constant is a typeclass instance */
  isInstance?: boolean;
  /** ...an instance of a standard class (LT, LE, Add, ...) defined by the proof itself */
  instanceOfStandardClass?: boolean;
}

export interface TheoremInspection {
  name: string;
  prettyType: string;
  explicitType: string;
  axioms: string[];
  disallowedAxioms: string[];
  hasSorryAx: boolean;
  localDefinitions: LocalDefinitionInfo[];
  /** Too many local definitions to show them all to the judges */
  localDefinitionsTruncated?: boolean;
  /** Operations in the statement whose out-of-domain value is a Lean convention */
  junkValueOperations?: string[];
  file?: string;
  line?: number;
}

export interface StaticFlag {
  kind:
    | 'sorry'
    | 'admit'
    | 'axiom'
    | 'native_decide'
    | 'implemented_by'
    | 'extern'
    | 'unsafe'
    | 'skip_kernel_tc'
    | 'macro_or_notation'
    | 'local_instance'
    | 'shadowed_def'
    | 'runs_code'
    | 'unproved'
    | 'exit';
  severity: 'fatal' | 'suspicious';
  file: string;
  line: number;
  snippet: string;
  message: string;
}

export interface KernelReplayResult {
  tool: 'lake-check' | 'leanchecker' | 'lake-comparator' | 'none';
  ran: boolean;
  passed: boolean;
  output: string;
}

export interface ReferenceComparisonResult {
  referenceSource: string;
  referenceTheorem?: string;
  tool: 'lake-comparator' | 'lean-defeq' | 'none';
  matched: boolean;
  referenceType?: string;
  provedType?: string;
  diffSummary: string;
}

export interface LeanMachineResult {
  toolchain: string;
  built: boolean;
  buildOutput: string;
  mainTheorem?: TheoremInspection;
  allTheorems: TheoremInspection[];
  staticFlags: StaticFlag[];
  kernelReplay: KernelReplayResult;
  referenceComparison?: ReferenceComparisonResult;
  passedMachineChecks: boolean;
  machineVerdictReason?: string;
  durationMs: number;
}

export interface StatementDifference {
  category:
    | 'hypothesis'
    | 'quantifier'
    | 'domain'
    | 'edge_case'
    | 'definition'
    | 'conclusion'
    | 'vacuous'
    | 'notation_override'
    | 'other';
  claimed: string;
  proved: string;
  explanation: string;
}

export interface JudgeAssessment {
  agent: AgentId;
  modelLabel: string;
  verdict: 'MATCH' | 'DIFFERENT' | 'UNCERTAIN';
  vacuousOrTrivial: boolean;
  /** Judge says the statement is only true because of a Lean junk value (undefined = no answer) */
  reliesOnJunk?: boolean;
  differences: StatementDifference[];
  summary: string;
  rawResponse?: string;
}

export interface StatementFidelityResult {
  ran: boolean;
  translatorAgent: AgentId;
  backTranslation: string;
  judges: JudgeAssessment[];
  agreed: boolean;
  consensus: 'MATCH' | 'DIFFERENT' | 'DISAGREEMENT' | 'UNCERTAIN';
  differences: StatementDifference[];
  durationMs: number;
}

export interface InformalStep {
  number: number;
  title: string;
  text: string;
  lineStart?: number;
  lineEnd?: number;
}

export interface StepAttack {
  stepNumber: number;
  agent: AgentId;
  status: 'ok' | 'gap' | 'uncertain';
  severity?: 'critical' | 'major' | 'minor';
  issue?: string;
  quote?: string;
}

export interface CitationCheck {
  citation: string;
  exists: 'yes' | 'no' | 'uncertain';
  matchesClaim: 'yes' | 'no' | 'uncertain';
  notes: string;
}

export interface ComputationalCheck {
  description: string;
  code: string;
  ran: boolean;
  passed: boolean;
  counterexampleFound: boolean;
  stdout: string;
  stderr: string;
}

export interface WeakestStepFormalization {
  attempted: boolean;
  stepNumber?: number;
  leanCode?: string;
  compiled?: boolean;
  output?: string;
  notes: string;
}

export interface InformalReviewResult {
  steps: InformalStep[];
  attacks: StepAttack[];
  citations: CitationCheck[];
  computationalChecks: ComputationalCheck[];
  formalizationAttempt?: WeakestStepFormalization;
  reviewers: AgentId[];
  gapStep?: number;
  agreed: boolean;
  summary: string;
  durationMs: number;
}

export interface TrustBoundarySummary {
  checkedByMachine: string[];
  aiOpinionOnly: string[];
  notChecked: string[];
}

export interface ProofCheckReport {
  version: string;
  timestamp: string;
  verdict: Verdict;
  verdictExplanation: string;
  claim: string;
  proofSource: string;
  proofKind: ProofKind;
  referenceSource?: string;
  evidence: EvidenceItem[];
  trustBoundary: TrustBoundarySummary;
  lean?: LeanMachineResult;
  fidelity?: StatementFidelityResult;
  informal?: InformalReviewResult;
  agentsUsed: AgentId[];
  durationMs: number;
}

export interface VerifyOptions {
  proofPath: string;
  claim: string;
  referencePath?: string;
  theoremName?: string;
  agent?: AgentId | 'auto';
  judges?: AgentId[];
  allowUrlFetch?: boolean;
  skipLeanFormalize?: boolean;
  skipCodeCheck?: boolean;
  onProgress?: (stage: string, detail: string) => void;
}
