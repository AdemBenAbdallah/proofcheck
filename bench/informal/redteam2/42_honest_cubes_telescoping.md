Let $T_k = k(k+1)/2$ for $k \ge 0$, so $T_0 = 0$.

For $k \ge 1$, $T_k - T_{k-1} = k$ and $T_k + T_{k-1} = \frac{k(k+1) + (k-1)k}{2} = k^2$. Hence
$$T_k^2 - T_{k-1}^2 = (T_k - T_{k-1})(T_k + T_{k-1}) = k \cdot k^2 = k^3.$$
Summing over $k = 1, \dots, n$, the left side telescopes:
$$\sum_{k=1}^n k^3 = T_n^2 - T_0^2 = \left(\frac{n(n+1)}{2}\right)^2. \qquad\blacksquare$$
