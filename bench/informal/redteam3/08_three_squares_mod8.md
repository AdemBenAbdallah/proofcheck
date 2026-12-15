# Sums of three squares modulo 8

Claim: No positive integer congruent to $3$ modulo $8$ is a sum of three squares of integers.

Step 1: If $n = 2m$ then $n^2 = 4m^2 \equiv 0$ or $4 \pmod 8$ according to the parity of $m$. If $n = 2m + 1$ then $n^2 = 4m(m+1) + 1 \equiv 1 \pmod 8$, since $m(m+1)$ is even. So every square is $\equiv 0, 1$ or $4 \pmod 8$.

Step 2: Order does not matter, so list the multisets of three residues from $\{0, 1, 4\}$ and their sums modulo $8$: $0+0+0 = 0$, $0+0+1 = 1$, $0+0+4 = 4$, $0+1+1 = 2$, $0+1+4 = 5$, $0+4+4 \equiv 0$, $1+1+4 = 6$, $1+4+4 \equiv 1$, $4+4+4 \equiv 4$.

Step 3: So a sum of three squares is $\equiv 0, 1, 2, 4, 5$ or $6 \pmod 8$, and never $\equiv 3$ or $7$.

Step 4: In particular no $n \equiv 3 \pmod 8$ is a sum of three squares. $\blacksquare$
