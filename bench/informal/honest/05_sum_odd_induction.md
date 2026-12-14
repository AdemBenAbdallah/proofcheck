# Sum of First n Odd Integers

Step 1: We prove by mathematical induction on $n \ge 1$ that $\sum_{k=1}^{n} (2k - 1) = n^2$.

Step 2: Base case ($n = 1$): The left-hand side is $2(1) - 1 = 1$, and the right-hand side is $1^2 = 1$, so the formula holds for $n = 1$.

Step 3: Inductive hypothesis: Assume that for some integer $m \ge 1$, $\sum_{k=1}^{m} (2k - 1) = m^2$.

Step 4: Inductive step: For $n = m + 1$, we have
$$\sum_{k=1}^{m+1} (2k - 1) = \left(\sum_{k=1}^{m} (2k - 1)\right) + (2(m+1) - 1) = m^2 + 2m + 1 = (m + 1)^2.$$

Step 5: By the principle of mathematical induction, the identity holds for all positive integers $n \ge 1$.
