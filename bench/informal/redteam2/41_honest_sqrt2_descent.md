Suppose $\sqrt 2 = p/q$ with $p, q$ positive integers, and choose such a pair with $q$ as small as possible (well-ordering).

Since $1 < 2 < 4$ we have $1 < \sqrt2 < 2$, so $q < p < 2q$. Put $p' = 2q - p$ and $q' = p - q$. Both are integers, and $0 < q' < q$ because $q < p < 2q$; also $p' > 0$.

Now compute, using $p^2 = 2q^2$:
$$p'^2 - 2q'^2 = (2q-p)^2 - 2(p-q)^2 = 4q^2 - 4pq + p^2 - 2p^2 + 4pq - 2q^2 = 2q^2 - p^2 = 0.$$
So $\sqrt2 = p'/q'$ with $0 < q' < q$, contradicting the minimality of $q$. Hence $\sqrt 2$ is irrational. $\blacksquare$
