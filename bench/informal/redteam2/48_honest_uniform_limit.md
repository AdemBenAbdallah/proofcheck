Fix $x_0 \in [0,1]$ and $\varepsilon > 0$.

By uniform convergence choose $N$ with $|f_N(y) - f(y)| < \varepsilon/3$ for **all** $y \in [0,1]$. This $N$ does not depend on $x_0$ or on the point $y$.

Since $f_N$ is continuous at $x_0$, choose $\delta > 0$ with $|f_N(x) - f_N(x_0)| < \varepsilon/3$ whenever $|x - x_0| < \delta$.

Then for $|x - x_0| < \delta$:
$$|f(x) - f(x_0)| \le |f(x) - f_N(x)| + |f_N(x) - f_N(x_0)| + |f_N(x_0) - f(x_0)| < \tfrac\varepsilon3 + \tfrac\varepsilon3 + \tfrac\varepsilon3 = \varepsilon.$$
So $f$ is continuous at $x_0$, and $x_0$ was arbitrary. $\blacksquare$
