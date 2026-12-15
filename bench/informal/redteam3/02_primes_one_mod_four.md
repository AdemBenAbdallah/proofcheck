# Primes of the form 4k+1

Claim: There are infinitely many primes congruent to $1$ modulo $4$.

Step 1: Suppose there are only finitely many, $p_1, \dots, p_k$. Put $x = 2p_1 p_2 \cdots p_k$ and $N = x^2 + 1$.

Step 2: $N$ is odd and $N > 1$, so it has an odd prime divisor $p$.

Step 3: $p$ is none of the $p_i$: each $p_i$ divides $x^2 = N - 1$, so a $p_i$ dividing $N$ would divide $1$.

Step 4: Modulo $p$ we have $x^2 \equiv -1$, so $p \nmid x$ and $x^4 \equiv 1$. The order of $x$ modulo $p$ divides $4$. It is not $1$ or $2$, since either would give $x^2 \equiv 1$, i.e. $-1 \equiv 1$, i.e. $p \mid 2$, impossible for odd $p$. So the order is exactly $4$.

Step 5: By Fermat's little theorem $x^{p-1} \equiv 1 \pmod p$, so the order $4$ divides $p - 1$, i.e. $p \equiv 1 \pmod 4$. This is a prime $\equiv 1 \pmod 4$ outside the list, a contradiction. $\blacksquare$
