# A ratio bound for positive series

Claim: If $a_n > 0$ and $\dfrac{a_{n+1}}{a_n} \le 1 - \dfrac{1}{n+1}$ for every $n \ge 1$, then $\sum_{n \ge 1} a_n$ converges.

Step 1: Put $r_n = a_{n+1}/a_n$. By hypothesis $0 < r_n \le 1 - \frac{1}{n+1} < 1$ for every $n$.

Step 2: Telescoping, $a_{n+1} = a_1 r_1 r_2 \cdots r_n$ for every $n \ge 1$.

Step 3: Let $r = \sup_n r_n$. Every $r_n$ is strictly less than $1$, so $r < 1$.

Step 4: Then $a_{n+1} \le a_1 r^n$ for all $n$, and $\sum a_1 r^n$ is a convergent geometric series. By comparison $\sum a_n$ converges. $\blacksquare$
