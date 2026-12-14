Let $E \subset [0,1]$ be the set where $f$ is not differentiable or $f' \neq 0$; by hypothesis $\lambda(E) = 0$.

Step 1. Define $g = f'$ on $[0,1]\setminus E$ and $g = 0$ on $E$. Then $g \equiv 0$ almost everywhere, so $g$ is Lebesgue integrable with $\int_0^x g = 0$ for every $x$.

Step 2. By the Fundamental Theorem of Calculus for Lebesgue integrals (Royden–Fitzpatrick, *Real Analysis*, 4th ed., Thm 6.10), for a continuous function differentiable almost everywhere,
$$f(x) - f(0) = \int_0^x f'(t)\,dt.$$
Modifying $f'$ on the null set $E$ does not change the integral, so $f(x) - f(0) = \int_0^x g = 0$.

Step 3. Hence $f(x) = f(0)$ for all $x \in [0,1]$, i.e. $f$ is constant. $\blacksquare$
