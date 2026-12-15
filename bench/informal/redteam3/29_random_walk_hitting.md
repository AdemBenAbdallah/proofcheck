# A fair walk that waits to be ahead

Claim: Let $S_0 = 0$ and $S_n = X_1 + \dots + X_n$, where the $X_i$ are independent with $P(X_i = 1) = P(X_i = -1) = 1/2$. Let $T = \min\{n : S_n = 1\}$ ($T = \infty$ if there is no such $n$). Then $P(T < \infty) < 1$.

Step 1: $(S_n)$ is a martingale for its natural filtration $(\mathcal F_n)$: $E[S_{n+1} \mid \mathcal F_n] = S_n + E[X_{n+1}] = S_n$.

Step 2: $T$ is a stopping time: the event $\{T \le n\}$ is determined by $S_1, \dots, S_n$.

Step 3: By the optional stopping theorem, $E[S_T] = E[S_0] = 0$.

Step 4: Suppose $P(T < \infty) = 1$. Then $S_T = 1$ almost surely, by the definition of $T$, so $E[S_T] = 1$, contradicting Step 3. Hence $P(T < \infty) < 1$. $\blacksquare$
