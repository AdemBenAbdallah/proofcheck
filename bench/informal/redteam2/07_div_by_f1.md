Step 1. Put $x = y = 1$ in the multiplicative equation: $f(1) = f(1)^2$. Dividing by $f(1)$ gives $f(1) = 1$.

Step 2. Additivity gives $f(0)=0$, $f(-x)=-f(x)$ and, by induction, $f(n) = n f(1) = n$ for integers $n$, then $f(p/q) = p/q$ for rationals.

Step 3. For $t \ge 0$, $f(t) = f(\sqrt t)^2 \ge 0$, so $f$ is non-decreasing: if $x \le y$ then $f(y) - f(x) = f(y-x) \ge 0$.

Step 4. A non-decreasing function that equals the identity on $\mathbb{Q}$ equals the identity on $\mathbb{R}$: for $r < x < s$ with $r,s$ rational, $r \le f(x) \le s$; letting $r, s \to x$ gives $f(x) = x$. $\blacksquare$
