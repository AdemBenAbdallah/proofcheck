We prove $\lim_{x\to 0} \frac{\sin x}{x} = 1$ from first principles of differential calculus.

Step 1. Both $\sin x$ and $x$ are differentiable on $\mathbb{R}$ and tend to $0$ as $x \to 0$, so the quotient is a $0/0$ indeterminate form, and $\frac{d}{dx} x = 1 \neq 0$ near $0$.

Step 2. Recall the derivative of sine, computed directly from the definition:
$$\sin'(x) = \lim_{h\to 0}\frac{\sin(x+h)-\sin x}{h} = \cos x,$$
using the addition formula. In particular $\sin'(0) = \cos 0 = 1$.

Step 3. By L'Hôpital's rule (Rudin, *Principles*, Thm 5.13),
$$\lim_{x\to 0}\frac{\sin x}{x} = \lim_{x\to 0}\frac{\cos x}{1} = \cos 0 = 1. \qquad\blacksquare$$
