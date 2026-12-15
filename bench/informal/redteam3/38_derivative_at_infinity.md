# Derivatives of functions with a limit

Claim: If $f : \mathbb{R} \to \mathbb{R}$ is differentiable and $\lim_{x \to \infty} f(x) = L$ exists (finite), then $\lim_{x \to \infty} f'(x) = 0$.

Step 1: For each $x > 0$, the mean value theorem on $[x, x+1]$ gives $\xi_x \in (x, x+1)$ with $f'(\xi_x) = f(x+1) - f(x)$.

Step 2: As $x \to \infty$, $f(x+1) - f(x) \to L - L = 0$, so $f'(\xi_x) \to 0$.

Step 3: Since $\xi_x > x$, the points $\xi_x$ tend to infinity and reach arbitrarily far out as $x$ ranges over $(0, \infty)$. Therefore $f'(t) \to 0$ as $t \to \infty$. $\blacksquare$
