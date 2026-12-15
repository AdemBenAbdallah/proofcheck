# Committees with a chair

Claim: For every integer $n \ge 1$, $\displaystyle\sum_{k=0}^{n} k \binom{n}{k} = n\, 2^{n-1}$.

Step 1: Count the pairs $(S, c)$ where $S \subseteq \{1, \dots, n\}$ and $c \in S$ (a committee with a chosen chair).

Step 2: First choose $S$ of size $k$ ($\binom{n}{k}$ ways), then the chair inside it ($k$ ways). Summing over $k$ gives $\sum_{k=0}^{n} k\binom nk$ pairs.

Step 3: Alternatively, first choose the chair $c$ ($n$ ways), then the rest of the committee $S \setminus \{c\}$, which is an arbitrary subset of the other $n - 1$ people ($2^{n-1}$ ways). This gives $n\,2^{n-1}$ pairs, each exactly once since $(c, S \setminus\{c\})$ determines $(S, c)$ and vice versa.

Step 4: Both counts count the same finite set, so they are equal. $\blacksquare$
