# Ordinary lines

Claim: Let $S$ be a set of points in the plane, not all on one line. Then some line contains exactly two points of $S$.

Step 1: Call a line *connecting* if it contains at least two points of $S$. Suppose, for contradiction, that every connecting line contains at least three points of $S$.

Step 2: Since $S$ is not contained in a line, there are pairs $(P, \ell)$ with $P \in S$, $\ell$ a connecting line and $P \notin \ell$. Among all such pairs choose one for which the distance $d(P, \ell) > 0$ is smallest.

Step 3: Let $Q$ be the foot of the perpendicular from $P$ to $\ell$. The line $\ell$ contains at least three points of $S$, so two of them, $A$ and $B$, lie on the same closed half-line of $\ell$ starting at $Q$; label them so that $B$ lies on the segment $QA$ (possibly $B = Q$).

Step 4: The line $PA$ is connecting and $B \notin PA$ (it meets $\ell$ only at $A \ne B$). The distance from points of segment $QA$ to line $PA$ decreases linearly from $Q$ to $A$, so $d(B, PA) \le d(Q, PA) = \dfrac{PQ \cdot QA}{PA} < PQ = d(P, \ell)$.

Step 5: The pair $(B, PA)$ contradicts the minimality in Step 2. Hence some connecting line contains exactly two points of $S$. $\blacksquare$
