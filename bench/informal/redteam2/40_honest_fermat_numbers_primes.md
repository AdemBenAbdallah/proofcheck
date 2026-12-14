Let $F_n = 2^{2^n}+1$ for $n \ge 0$.

First, $\prod_{k=0}^{n-1} F_k = F_n - 2$ for every $n \ge 1$. For $n = 1$ this reads $F_0 = 3 = F_1 - 2$. If it holds for $n$, then $\prod_{k=0}^{n} F_k = (F_n - 2)F_n = (2^{2^n}-1)(2^{2^n}+1) = 2^{2^{n+1}} - 1 = F_{n+1} - 2$.

Next, distinct Fermat numbers are coprime. Let $m < n$ and let $d$ divide both $F_m$ and $F_n$. Then $d$ divides $\prod_{k<n} F_k = F_n - 2$, hence $d \mid 2$. Every $F_k$ is odd, so $d = 1$.

Finally, each $F_n \ge 3$ has a prime factor $q_n$. If $m \ne n$ then $q_m \ne q_n$, because a common prime would divide $\gcd(F_m, F_n) = 1$. So $n \mapsto q_n$ is an injection from $\mathbb{N}$ into the primes, and there are infinitely many primes. $\blacksquare$
