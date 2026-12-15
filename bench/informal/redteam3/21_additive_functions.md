# Additive functions on the reals

Claim: If $f : \mathbb{R} \to \mathbb{R}$ satisfies $f(x + y) = f(x) + f(y)$ for all real $x, y$, then $f(x) = f(1)\,x$ for every real $x$.

Step 1: Putting $x = y = 0$ gives $f(0) = 2f(0)$, so $f(0) = 0$. Putting $y = -x$ gives $f(-x) = -f(x)$.

Step 2: By induction, $f(nx) = n f(x)$ for every positive integer $n$ and real $x$; with Step 1 this holds for all $n \in \mathbb{Z}$.

Step 3: For a rational $q = m/n$ with $n > 0$: $n f(q) = f(nq) = f(m) = m f(1)$, so $f(q) = q f(1)$.

Step 4: Every real $x$ is the limit of a sequence of rationals $q_k \to x$, and $f(q_k) = q_k f(1) \to x f(1)$. Since $f$ is additive, it respects these limits, so $f(x) = \lim f(q_k) = x f(1)$. $\blacksquare$
