# Reciprocals under a fixed sum

Claim: If $x, y, z > 0$ and $x + y + z = 3$, then $\dfrac1x + \dfrac1y + \dfrac1z \ge 3$.

Step 1: For every $t > 0$: $\dfrac1t - (2 - t) = \dfrac{1 - 2t + t^2}{t} = \dfrac{(t-1)^2}{t} \ge 0$. So $\dfrac1t \ge 2 - t$ for all $t > 0$ (the tangent line to $1/t$ at $t = 1$).

Step 2: Apply Step 1 to $t = x, y, z$, which are positive, and add: $\dfrac1x + \dfrac1y + \dfrac1z \ge 6 - (x + y + z) = 6 - 3 = 3$.

Step 3: Equality requires $(t-1)^2 = 0$ for each variable, i.e. $x = y = z = 1$, which satisfies $x + y + z = 3$. $\blacksquare$
