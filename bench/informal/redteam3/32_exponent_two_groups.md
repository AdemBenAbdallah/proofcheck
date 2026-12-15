# Groups of exponent two

Claim: If every element $g$ of a group $G$ satisfies $g^2 = e$, then $G$ is abelian.

Step 1: For every $g \in G$, $g^2 = e$ means $g \cdot g = e$, so $g^{-1} = g$.

Step 2: Let $a, b \in G$. Then $ab \in G$, so by Step 1 applied to $ab$: $ab = (ab)^{-1} = b^{-1} a^{-1}$.

Step 3: By Step 1 applied to $a$ and $b$, $b^{-1} a^{-1} = ba$. Hence $ab = ba$ for all $a, b$. $\blacksquare$
