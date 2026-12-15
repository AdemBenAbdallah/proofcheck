# Leaves of a tree

Claim: Every finite tree with at least two vertices has at least two leaves (vertices of degree $1$).

Step 1: A tree is connected and has at least two vertices, so it has an edge and hence paths of length at least $1$. The graph is finite, so it has finitely many paths, and we may choose a path $P = v_0 v_1 \cdots v_k$ of maximum length; then $k \ge 1$.

Step 2: Let $w$ be a neighbour of $v_0$ other than $v_1$. If $w = v_i$ for some $i \ge 2$, then $v_0 v_1 \cdots v_i v_0$ is a cycle, impossible in a tree. If $w$ is not on $P$, then $w v_0 v_1 \cdots v_k$ is a longer path, contradicting the choice of $P$. So $v_1$ is the only neighbour of $v_0$, and $v_0$ is a leaf.

Step 3: The same argument at the other end shows $v_k$ is a leaf, and $v_0 \ne v_k$ because $k \ge 1$. So the tree has at least two leaves. $\blacksquare$
