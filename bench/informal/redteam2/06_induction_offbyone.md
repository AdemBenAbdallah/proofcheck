We argue by induction on $n \ge 1$.

Step 1 (base). For $n = 1$: $2^1 = 2 \ge 1 = 1^2$.

Step 2 (inductive step). Assume $2^n \ge n^2$ for some $n \ge 1$. Then
$$2^{n+1} = 2\cdot 2^n \ge 2n^2 = n^2 + n^2 \ge n^2 + 2n + 1 = (n+1)^2,$$
where we used $n^2 \ge 2n + 1$, which is equivalent to $(n-1)^2 \ge 2$, true for the integers under consideration.

Step 3. By induction, $2^n \ge n^2$ for all $n \ge 1$. $\blacksquare$
