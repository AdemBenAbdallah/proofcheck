# Continuity of pointwise limits

Claim: If continuous functions $f_n : [0,1] \to \mathbb{R}$ converge pointwise to $f$, then $f$ is continuous.

Step 1: Fix $x \in [0,1]$ and $\varepsilon > 0$. For any $y \in [0,1]$ and any $N$, $|f(y) - f(x)| \le |f(y) - f_N(y)| + |f_N(y) - f_N(x)| + |f_N(x) - f(x)|$.

Step 2: By pointwise convergence at $x$ and at $y$, choose $N$ so large that $|f_N(x) - f(x)| < \varepsilon/3$ and $|f_N(y) - f(y)| < \varepsilon/3$.

Step 3: Since $f_N$ is continuous at $x$, choose $\delta > 0$ such that $|f_N(y) - f_N(x)| < \varepsilon/3$ whenever $|y - x| < \delta$.

Step 4: Then for every $y$ with $|y - x| < \delta$, the three terms in Step 1 are each less than $\varepsilon/3$, so $|f(y) - f(x)| < \varepsilon$. Hence $f$ is continuous at $x$. $\blacksquare$
