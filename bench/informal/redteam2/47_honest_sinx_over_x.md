Take $0 < x < \pi/2$ and the unit circle with centre $O$, $A = (1,0)$, $P = (\cos x, \sin x)$, and $Q = (1, \tan x)$ on the tangent line at $A$.

Triangle $OAP$ lies inside the circular sector $OAP$, which lies inside triangle $OAQ$. Comparing areas:
$$\tfrac12 \sin x \le \tfrac12 x \le \tfrac12 \tan x.$$
Dividing by $\tfrac12\sin x > 0$ gives $1 \le \frac{x}{\sin x} \le \frac{1}{\cos x}$, i.e. $\cos x \le \frac{\sin x}{x} \le 1$.

Both $\frac{\sin x}{x}$ and $\cos x$ are even functions, so the same bounds hold for $-\pi/2 < x < 0$. Since $\cos$ is continuous with $\cos 0 = 1$, the squeeze theorem gives $\lim_{x\to0}\frac{\sin x}{x} = 1$. $\blacksquare$
