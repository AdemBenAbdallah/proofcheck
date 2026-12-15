# Fixed points on an interval

Claim: Every continuous function $f : [0,1] \to [0,1]$ has a fixed point.

Step 1: Let $g(x) = f(x) - x$. Then $g$ is continuous on $[0,1]$.

Step 2: $g(0) = f(0) \ge 0$ and $g(1) = f(1) - 1 \le 0$, because $f$ takes values in $[0,1]$.

Step 3: If $g(0) = 0$ or $g(1) = 0$, then $0$ or $1$ is a fixed point. Otherwise $g(0) > 0 > g(1)$, and the intermediate value theorem on the interval $[0,1]$ gives $c \in (0,1)$ with $g(c) = 0$, i.e. $f(c) = c$. $\blacksquare$
