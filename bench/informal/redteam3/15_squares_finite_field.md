# Squares in finite fields

Claim: In every finite field $F$, exactly half of the nonzero elements are squares.

Step 1: Let $q = |F|$. The nonzero elements form an abelian group $F^\times$ of order $q - 1$, and $s(x) = x^2$ is a group homomorphism $F^\times \to F^\times$.

Step 2: $\ker s = \{x : x^2 = 1\}$. Since $x^2 - 1 = (x - 1)(x + 1)$ and a field has no zero divisors, $x^2 = 1$ exactly when $x = 1$ or $x = -1$.

Step 3: The elements $1$ and $-1$ are two distinct elements of $F$, so $|\ker s| = 2$.

Step 4: By the first isomorphism theorem $|s(F^\times)| = |F^\times| / |\ker s| = (q - 1)/2$. The nonzero squares are exactly $s(F^\times)$, so exactly half of the nonzero elements are squares. $\blacksquare$
