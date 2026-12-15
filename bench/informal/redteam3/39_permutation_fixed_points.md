# Fixed points of a random permutation

Claim: Let $\sigma$ be a uniformly random permutation of $\{1, \dots, n\}$, $n \ge 1$. The expected number of fixed points of $\sigma$ is $1$.

Step 1: Let $X$ be the number of fixed points and $I_i$ the indicator of the event $\sigma(i) = i$, so $X = \sum_{i=1}^n I_i$.

Step 2: For each $i$, the permutations with $\sigma(i) = i$ correspond to permutations of the other $n - 1$ elements, so $P(\sigma(i) = i) = (n-1)!/n! = 1/n$ and $E[I_i] = 1/n$.

Step 3: Linearity of expectation holds for any random variables, with no independence needed (the $I_i$ are in fact dependent). So $E[X] = \sum_i E[I_i] = n \cdot \tfrac1n = 1$. $\blacksquare$
