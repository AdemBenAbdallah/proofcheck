# Common divisors of 2^a - 1 and 2^b - 1

Claim: For all positive integers $a, b$: $\gcd(2^a - 1, 2^b - 1) = 2^{\gcd(a,b)} - 1$.

Step 1: Write $G(a, b) = \gcd(2^a - 1, 2^b - 1)$ for integers $a, b \ge 0$ (so $2^0 - 1 = 0$). $G$ is symmetric in $a, b$.

Step 2: For $a \ge b \ge 0$: $2^a - 1 = 2^{a-b}(2^b - 1) + (2^{a-b} - 1)$. Since $\gcd(m, n) = \gcd(m - qn, n)$ for any integer $q$, we get $G(a, b) = G(a - b, b)$.

Step 3: So $G$ is unchanged by the subtractive step $(a, b) \mapsto (a - b, b)$ with $a \ge b$, the same step that subtractive Euclid uses and that preserves $\gcd(a, b)$.

Step 4: Starting from $(a, b)$ and repeatedly subtracting the smaller from the larger (swapping by symmetry), we reach a pair $(d, 0)$ with $d = \gcd(a, b)$. Then $G(a, b) = G(d, 0) = \gcd(2^d - 1, 0) = 2^d - 1$. $\blacksquare$
