# Derivatives of uniform limits

Claim: Let $f_n : \mathbb{R} \to \mathbb{R}$ be differentiable and suppose $f_n \to f$ uniformly on $\mathbb{R}$. Then $f$ is differentiable and $f'(x) = \lim_{n\to\infty} f_n'(x)$ for every $x$.

Step 1: Fix $x$. For $h \ne 0$ set $D_n(h) = \dfrac{f_n(x+h) - f_n(x)}{h}$ and $D(h) = \dfrac{f(x+h) - f(x)}{h}$. For each $n$, $\lim_{h \to 0} D_n(h) = f_n'(x)$.

Step 2: For every $h \neq 0$, $|D_n(h) - D(h)| \le \dfrac{|f_n(x+h) - f(x+h)| + |f_n(x) - f(x)|}{|h|} \le \dfrac{2\|f_n - f\|_\infty}{|h|}$. In particular $D_n(h) \to D(h)$ as $n \to \infty$ for each fixed $h$.

Step 3: The bound in Step 2 is governed by $\|f_n - f\|_\infty$, which tends to $0$ by uniform convergence and does not depend on any point. Hence $D_n \to D$ uniformly in $h$ on $\{h \ne 0\}$.

Step 4: By the Moore–Osgood theorem, if $D_n \to D$ uniformly on a punctured neighbourhood of $0$ and each $\lim_{h\to 0} D_n(h)$ exists, then $\lim_{n} \lim_{h \to 0} D_n(h)$ and $\lim_{h \to 0} D(h)$ both exist and are equal. So $f'(x)$ exists and equals $\lim_n f_n'(x)$. $\blacksquare$
