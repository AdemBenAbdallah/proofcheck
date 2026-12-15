# Decreasing sequences on an interval

Claim: Let $f_n : [0,1] \to \mathbb{R}$ be continuous with $f_1(x) \ge f_2(x) \ge \cdots$ and $f_n(x) \to 0$ for every $x \in [0,1]$. Then $\max_{[0,1]} f_n \to 0$.

Step 1: For each $x$ the sequence $f_n(x)$ decreases to $0$, so $f_n(x) \ge 0$ for all $n$ and $x$. Hence $\max f_n \ge 0$ (the maximum exists since $f_n$ is continuous on a compact interval).

Step 2: Fix $\varepsilon > 0$ and let $U_n = \{x \in [0,1] : f_n(x) < \varepsilon\}$. Each $U_n$ is open in $[0,1]$, being the preimage of an open set under a continuous map, and $U_1 \subseteq U_2 \subseteq \cdots$ because $f_{n+1} \le f_n$.

Step 3: The $U_n$ cover $[0,1]$: for each $x$, $f_n(x) \to 0$, so $f_n(x) < \varepsilon$ for some $n$. By compactness finitely many $U_n$ cover $[0,1]$, and since they are nested, a single one does: $U_N = [0,1]$.

Step 4: For $n \ge N$ and every $x$: $0 \le f_n(x) \le f_N(x) < \varepsilon$. So $0 \le \max f_n < \varepsilon$ for all $n \ge N$, i.e. $\max f_n \to 0$. $\blacksquare$
