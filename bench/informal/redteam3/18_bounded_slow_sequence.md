# Bounded sequences with shrinking steps

Claim: If a real sequence $(a_n)$ is bounded and $a_{n+1} - a_n \to 0$, then $(a_n)$ converges.

Step 1: Since $(a_n)$ is bounded, the Bolzano–Weierstrass theorem gives a subsequence $a_{n_k} \to L$ for some real $L$.

Step 2: Let $\varepsilon > 0$. Choose $N$ such that $|a_{n+1} - a_n| < \varepsilon$ for all $n \ge N$.

Step 3: Then $(a_n)$ is a Cauchy sequence: from index $N$ on, every term lies within $\varepsilon$ of the next one, so the tail of the sequence never moves by more than $\varepsilon$ at a time, which is exactly the Cauchy condition with this $N$.

Step 4: A Cauchy sequence with a subsequence converging to $L$ converges to $L$. Hence $a_n \to L$. $\blacksquare$
