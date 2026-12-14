Step 1: Notation. Let $F_n = 2^{2^n}+1$.

Step 2: Known facts we use.
1. $F_0, \dots, F_4 = 3, 5, 17, 257, 65537$ are prime (direct check).
2. Every prime divisor $q$ of $F_n$ ($n \ge 2$) satisfies $q \equiv 1 \pmod{2^{n+2}}$ (Euler–Lucas).

Step 3: Conclusion.
1. By fact 2, every prime divisor of $F_n$ is at least $2^{n+2}+1$, which exceeds $\sqrt{F_n}$ for every $n \ge 2$.
2. A number with no prime divisor up to its square root is prime, so $F_n$ is prime for every $n \ge 2$, and by fact 1 also for $n = 0, 1$. $\blacksquare$
