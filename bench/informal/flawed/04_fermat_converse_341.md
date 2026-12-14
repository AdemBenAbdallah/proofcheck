# Converse of Fermat's Little Theorem Fallacy (AI Number-Theory Audit Failure Mode)
# Public Source: https://github.com/teorth/erdosproblems & https://arxiv.org/abs/2503.21934

Claim: If $n \ge 3$ is an odd integer satisfying $2^{n-1} \equiv 1 \pmod{n}$, then $n$ must be prime.

Step 1: By Fermat's Little Theorem, for every odd prime $p$, we have $2^{p-1} \equiv 1 \pmod{p}$.

Step 2: Now suppose $n \ge 3$ is an odd integer satisfying $2^{n-1} \equiv 1 \pmod{n}$.

Step 3: Since the congruence $2^{n-1} \equiv 1 \pmod{n}$ characterizes the multiplicative group $(\mathbb{Z}/n\mathbb{Z})^\times$ having order $n - 1$, Fermat's Little Theorem implies in reverse that $n$ cannot have any nontrivial proper divisors.

Step 4: Consequently, every odd integer $n \ge 3$ with $2^{n-1} \equiv 1 \pmod{n}$ is prime.
