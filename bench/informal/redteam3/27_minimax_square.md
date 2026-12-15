# Max-min equals min-max

Claim: For every continuous $f : [0,1] \times [0,1] \to \mathbb{R}$: $\displaystyle\max_{x}\min_{y} f(x, y) = \min_{y}\max_{x} f(x, y)$.

Step 1: Put $m(x) = \min_y f(x, y)$ and $M(y) = \max_x f(x, y)$. Since $f$ is uniformly continuous on the compact square, $m$ and $M$ are continuous, so $\max_x m(x)$ and $\min_y M(y)$ exist.

Step 2: For any $x, y$: $m(x) \le f(x, y) \le M(y)$. Taking the maximum over $x$ on the left and the minimum over $y$ on the right gives $\max_x \min_y f \le \min_y \max_x f$.

Step 3: For the reverse inequality, let $y^*$ minimise $M$, and let $x^*$ maximise $f(\cdot, y^*)$, so $f(x^*, y^*) = M(y^*) = \min_y \max_x f$. Since $y^*$ was chosen to make the largest value in its column as small as possible, $y^*$ also minimises $f(x^*, \cdot)$.

Step 4: Hence $m(x^*) = f(x^*, y^*) = \min_y \max_x f$, and so $\max_x \min_y f \ge m(x^*) = \min_y \max_x f$. With Step 2 the two sides are equal. $\blacksquare$
