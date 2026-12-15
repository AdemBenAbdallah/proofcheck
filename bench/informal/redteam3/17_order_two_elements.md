# Elements of order dividing two

Claim: For every finite group $G$, the set $H = \{g \in G : g^2 = e\}$ is a subgroup of $G$; in particular $|H|$ divides $|G|$.

Step 1: $e^2 = e$, so $e \in H$ and $H$ is non-empty.

Step 2: If $g \in H$ then $g \cdot g = e$, so $g^{-1} = g \in H$. Thus $H$ is closed under inverses.

Step 3: If $a, b \in H$, then $(ab)^2 = a^2 b^2 = e \cdot e = e$, so $ab \in H$. Thus $H$ is closed under products.

Step 4: So $H$ is a subgroup, and by Lagrange's theorem $|H|$ divides $|G|$. $\blacksquare$
