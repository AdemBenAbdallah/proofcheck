# Pigeonhole Principle Modulo n

Step 1: Let $n \ge 1$ be a positive integer, and let $a_1, a_2, \dots, a_{n+1}$ be any $n+1$ integers.

Step 2: By the Division Algorithm, each integer $a_i$ has a unique remainder $r_i \in \{0, 1, \dots, n-1\}$ upon division by $n$.

Step 3: There are only $n$ possible values in $\{0, 1, \dots, n-1\}$, while there are $n+1$ integers $a_1, \dots, a_{n+1}$.

Step 4: By the Pigeonhole Principle, there must exist distinct indices $i \ne j$ such that $r_i = r_j$.

Step 5: Since $a_i$ and $a_j$ have the same remainder modulo $n$, their difference $a_i - a_j$ is divisible by $n$.
