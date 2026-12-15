# Maximal matchings

Claim: In every finite graph, every maximal matching (a matching to which no edge of the graph can be added) has the largest possible number of edges among all matchings.

Step 1: Let $M$ be a maximal matching and $M^*$ any matching. We show $|M^*| \le |M|$.

Step 2: By maximality, every edge of $M^*$ shares an endpoint with some edge of $M$; otherwise it could be added to $M$. For each $e^* \in M^*$ pick such an edge $\varphi(e^*) \in M$ (taking $\varphi(e^*) = e^*$ when $e^* \in M$).

Step 3: The map $\varphi : M^* \to M$ is injective: two distinct edges of $M^*$ are disjoint, because $M^*$ is a matching, so they cannot both share an endpoint with the same edge of $M$.

Step 4: Hence $|M^*| \le |M|$, and $M$ is a maximum matching. $\blacksquare$
