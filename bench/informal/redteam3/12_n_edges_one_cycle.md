# Graphs with as many edges as vertices

Claim: If a finite simple graph $G$ has $n$ vertices, exactly $n$ edges and no isolated vertices, then $G$ contains exactly one cycle.

Step 1: Let $T$ be a spanning tree of $G$: start with no edges and keep adding edges of $G$ that do not close a cycle until no more can be added. A tree on $n$ vertices has $n - 1$ edges.

Step 2: Since $G$ has $n$ edges, exactly one edge $e = uv$ of $G$ is not in $T$.

Step 3: $T + e = G$ contains a cycle: $e$ together with the unique $u$–$v$ path in $T$. So $G$ has at least one cycle.

Step 4: Every cycle of $G$ uses $e$, because $T$ is acyclic. A cycle through $e$ consists of $e$ and a $u$–$v$ path in $G - e = T$, and that path is unique. So $G$ has exactly one cycle. $\blacksquare$
