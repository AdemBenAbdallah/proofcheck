# The integrals of n x^n vanish in the limit

Step 1. For each fixed $x \in [0,1)$ we have $n x^n \to 0$ as $n \to \infty$, because $x^n$ decays geometrically and geometric decay beats the linear factor $n$ (ratio test: $\frac{(n+1)x^{n+1}}{n x^n} \to x < 1$). At the single point $x = 1$ the sequence is $n$, but a single point has Lebesgue measure zero.

Step 2. Hence $f_n(x) = n x^n \to 0$ almost everywhere on $[0,1]$. Each $f_n$ is continuous and non-negative, and the limit function is integrable, so by the Monotone Convergence Theorem we may exchange limit and integral:
$$\lim_{n\to\infty}\int_0^1 n x^n\,dx = \int_0^1 \lim_{n\to\infty} n x^n\,dx.$$

Step 3. The right-hand side is $\int_0^1 0\,dx = 0$. Therefore $\lim_{n\to\infty}\int_0^1 n x^n\,dx = 0$. $\blacksquare$
