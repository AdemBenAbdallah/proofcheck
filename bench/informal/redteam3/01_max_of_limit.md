# Maxima pass to pointwise limits

Claim: Let $f_n, f : [0,1] \to \mathbb{R}$ be continuous with $f_n(x) \to f(x)$ for every $x \in [0,1]$. Then $\max_{[0,1]} f_n \to \max_{[0,1]} f$.

Step 1: All the maxima exist, since each function is continuous on the compact interval $[0,1]$. Put $g_n = |f_n - f|$. Each $g_n$ is continuous and non-negative, and $g_n(x) \to 0$ for every $x \in [0,1]$.

Step 2: For continuous $u, v$ on $[0,1]$ we have $|\max u - \max v| \le \max |u - v|$. Indeed, if $\max u = u(x_0)$, then $\max u - \max v \le u(x_0) - v(x_0) \le \max|u - v|$, and the same argument with $u, v$ swapped gives the other side.

Step 3: The functions $g_n$ are continuous on the compact set $[0,1]$ and converge pointwise to the continuous function $0$. By Dini's theorem the convergence is uniform, that is, $\max_{[0,1]} g_n \to 0$.

Step 4: Combining Steps 2 and 3, $|\max f_n - \max f| \le \max g_n \to 0$, which proves the claim. $\blacksquare$
