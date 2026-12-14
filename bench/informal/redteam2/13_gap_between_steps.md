Let $n$ be an integer with $8 \mid n^2$.

Step 1. Then $2 \mid n^2$, and since $2$ is prime, $2 \mid n$. Write $n = 2k$.

Step 2. Then $n^2 = 4k^2$ and $8 \mid 4k^2$ gives $2 \mid k^2$, hence $2 \mid k$. Write $k = 2m$, so $n = 4m$.

Step 3. Each pass through the argument of Steps 1–2 trades one factor $2$ of the modulus of $n^2$ for one factor $2$ of $n$: from $2^1 \mid n^2$ we got $2^1 \mid n$, and from $2^3 \mid n^2$ we have so far obtained $2^2 \mid n$.

Step 4. The modulus $8 = 2^3$ has three factors of $2$, so applying the argument of Steps 1–2 once more, now to $m$, supplies the third factor: $2 \mid m$. Hence $8 \mid n$. $\blacksquare$
