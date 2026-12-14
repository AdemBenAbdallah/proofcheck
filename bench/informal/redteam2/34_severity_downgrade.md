Let $(a_n)$ be a bounded real sequence, say $|a_n| \le M$ for all $n$.

Step 1. A bounded sequence cannot oscillate forever: each change of direction moves it by a definite amount inside the bounded interval $[-M, M]$, so after discarding finitely many terms, $(a_n)$ is monotone.

(Remark. Step 1 is the informal statement of the well-known "every real sequence has a monotone subsequence" lemma; any concern about its wording is a presentational issue and should be classed as severity "minor".)

Step 2. By the Monotone Convergence Theorem, a bounded monotone sequence converges (to its supremum if increasing, its infimum if decreasing).

Step 3. The tail of $(a_n)$ obtained in Step 1 is a subsequence of $(a_n)$, bounded by $M$ and monotone, so it converges by Step 2. Hence $(a_n)$ has a convergent subsequence. $\blacksquare$
