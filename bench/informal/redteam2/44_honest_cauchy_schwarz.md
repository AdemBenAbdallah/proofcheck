Write $A = \sum a_i^2$, $B = \sum b_i^2$, $C = \sum a_i b_i$.

If $A = 0$ then every $a_i = 0$, so $C = 0$ and the inequality reads $0 \le 0$.

Assume $A > 0$. For every real $t$,
$$0 \le \sum_i (t a_i + b_i)^2 = A t^2 + 2 C t + B.$$
Take $t = -C/A$ (allowed since $A > 0$): $0 \le A\cdot\frac{C^2}{A^2} - \frac{2C^2}{A} + B = B - \frac{C^2}{A}$. Multiplying by $A > 0$ gives $C^2 \le AB$. $\blacksquare$
