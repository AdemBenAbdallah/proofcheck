# Antiderivatives of -1/x^2

Claim: If $f : \mathbb{R} \setminus \{0\} \to \mathbb{R}$ is differentiable and $f'(x) = -1/x^2$ for every $x \neq 0$, then there is a constant $C$ with $f(x) = \dfrac1x + C$ for all $x \neq 0$.

Step 1: Let $g(x) = f(x) - \dfrac1x$ on $\mathbb{R}\setminus\{0\}$. Then $g$ is differentiable and $g'(x) = -\dfrac{1}{x^2} + \dfrac{1}{x^2} = 0$ for every $x \ne 0$.

Step 2: Let $a < b$ be any two points of the domain. Then $g$ is continuous on $[a, b]$ and differentiable on $(a, b)$, so by the mean value theorem there is $c \in (a, b)$ with $g(b) - g(a) = g'(c)(b - a) = 0$.

Step 3: Hence $g$ takes the same value, call it $C$, at any two points, so $g \equiv C$ and $f(x) = \dfrac1x + C$. $\blacksquare$
