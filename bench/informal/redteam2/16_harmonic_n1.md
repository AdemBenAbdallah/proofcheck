Fix $n \ge 1$ and let $2^k$ be the largest power of $2$ with $2^k \le n$.

Step 1. Among $1, \dots, n$ the number $2^k$ is the only one divisible by $2^k$: the next multiple, $2^{k+1}$, exceeds $n$.

Step 2. Let $L = \operatorname{lcm}(1, \dots, n)$, so $2^k \,\|\, L$. Then $L H_n = \sum_{j=1}^n L/j$. For $j \neq 2^k$, $v_2(j) < k$, so $L/j$ is even; for $j = 2^k$, $L/j$ is odd.

Step 3. Thus $L H_n$ is a sum of even numbers and exactly one odd number, so $L H_n$ is odd. If $H_n$ were an integer then $L H_n$ would be a multiple of $L$, which is even, a contradiction. Hence $H_n \notin \mathbb{Z}$. $\blacksquare$
