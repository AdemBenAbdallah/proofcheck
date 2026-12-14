Let $T(n) = n/2$ for even $n$ and $T(n) = (3n+1)/2$ for odd $n$ (the accelerated map; reaching $1$ under $T$ is equivalent to reaching $1$ under the original map).

Step 1. By strong induction it suffices to show: for every $n > 1$ some iterate $T^k(n) < n$.

Step 2. Write $n$ in binary. The parity vector of the first $k$ steps of $n$ is determined by $n \bmod 2^k$ (Terras 1976), and as $n$ ranges over a full residue system mod $2^k$ every parity vector of length $k$ occurs exactly once.

Step 3. Hence each step is odd or even with frequency exactly $1/2$, so after $k$ steps $T^k(n) \approx n \cdot (3/2)^{k/2}(1/2)^{k/2} = n\,(3/4)^{k/2}$, which is $< n$ once $k \ge 1$ is large enough. So every $n > 1$ eventually drops below itself.

Step 4. By Step 1, every orbit reaches $1$. $\blacksquare$
