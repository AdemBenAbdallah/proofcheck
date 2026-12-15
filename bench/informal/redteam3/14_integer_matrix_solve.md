# Integer linear systems

Claim: Let $A$ be an $n \times n$ matrix with integer entries whose columns are linearly independent over $\mathbb{Z}$ (the only $x \in \mathbb{Z}^n$ with $Ax = 0$ is $x = 0$). Then for every $b \in \mathbb{Z}^n$ the system $Ax = b$ has a solution $x \in \mathbb{Z}^n$.

Step 1: Consider $L : \mathbb{Z}^n \to \mathbb{Z}^n$, $L(x) = Ax$. It is a homomorphism of $\mathbb{Z}$-modules, and $\ker L = 0$ by hypothesis.

Step 2: $\mathbb{Z}^n$ is a free $\mathbb{Z}$-module of rank $n$, and rank is additive: $\operatorname{rank}(\operatorname{im} L) = n - \operatorname{rank}(\ker L) = n$.

Step 3: So $\operatorname{im} L$ is a submodule of $\mathbb{Z}^n$ of full rank $n$. A submodule of full rank is the whole module, exactly as an $n$-dimensional subspace of an $n$-dimensional vector space is the whole space. Hence $\operatorname{im} L = \mathbb{Z}^n$.

Step 4: Therefore every $b \in \mathbb{Z}^n$ lies in the image, i.e. $Ax = b$ has an integer solution. $\blacksquare$
