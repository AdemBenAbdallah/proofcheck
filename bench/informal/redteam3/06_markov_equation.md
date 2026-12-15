# A cubic Diophantine equation

Claim: The equation $x^2 + y^2 + z^2 = 3xyz$ has no solution in positive integers.

Step 1: Suppose solutions exist and choose one with $x + y + z$ as small as possible. Since the equation is symmetric we may order it as $x \ge y \ge z \ge 1$.

Step 2: Fix $y, z$. Then $x$ is a root of $t^2 - 3yz\,t + (y^2 + z^2) = 0$. By Vieta the other root is $x' = 3yz - x = \dfrac{y^2 + z^2}{x}$. The first expression shows $x'$ is an integer, the second that $x' > 0$, so $(x', y, z)$ is again a solution in positive integers.

Step 3: Because $x$ is the largest of the three numbers, $y^2 + z^2 < x^2$, and therefore $x' = (y^2 + z^2)/x < x$.

Step 4: Then $(x', y, z)$ is a positive solution with $x' + y + z < x + y + z$, contradicting the minimal choice in Step 1. Hence there is no solution. $\blacksquare$
