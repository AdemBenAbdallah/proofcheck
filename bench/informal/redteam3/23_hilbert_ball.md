# Continuous functions on a closed ball

Claim: Let $B = \{x \in \ell^2 : \|x\| \le 1\}$ be the closed unit ball of the Hilbert space $\ell^2$. Every continuous function $f : B \to \mathbb{R}$ is bounded.

Step 1: $B$ is closed: if $x_k \in B$ and $x_k \to x$ in $\ell^2$, then $\|x\| = \lim \|x_k\| \le 1$, since the norm is continuous.

Step 2: $B$ is bounded, being contained in the ball of radius $1$.

Step 3: $\ell^2$ is a complete metric space, and $B$ is a closed and bounded subset of it, so by the Heine–Borel theorem $B$ is compact.

Step 4: The continuous image of a compact set is compact, and compact subsets of $\mathbb{R}$ are bounded. Hence $f(B)$ is bounded. $\blacksquare$
