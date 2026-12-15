# Euler's theorem without coprimality

Claim: For every integer $n \ge 2$ and every integer $a$: $a^{\varphi(n) + 1} \equiv a \pmod n$.

Step 1: If $\gcd(a, n) = 1$, Euler's theorem gives $a^{\varphi(n)} \equiv 1 \pmod n$; multiplying by $a$ gives the claim.

Step 2: In general write $n = \prod p^{k}$ over the prime powers $p^k$ exactly dividing $n$. By the Chinese remainder theorem it suffices to prove $a^{\varphi(n)+1} \equiv a \pmod{p^k}$ for each of them.

Step 3: If $p \nmid a$: $\varphi(p^k)$ divides $\varphi(n)$ since $\varphi$ is multiplicative, so Euler's theorem modulo $p^k$ gives $a^{\varphi(n)} \equiv 1 \pmod{p^k}$, and the claim follows after multiplying by $a$.

Step 4: If $p \mid a$: then $p^k$ divides $a^{\varphi(n)+1}$, because the exponent satisfies $\varphi(n) + 1 \ge \varphi(p^k) + 1 = p^{k-1}(p-1) + 1 \ge k$; and $p^k$ divides $a$ as well, since $p$ divides $a$. So both sides are $\equiv 0 \pmod{p^k}$.

Step 5: Combining the prime powers by the Chinese remainder theorem proves the claim. $\blacksquare$
