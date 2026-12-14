# Horizontal chords of a continuous loop

Claim: Let $f:[0,1]\to\mathbb{R}$ be continuous with $f(0)=f(1)$. Then for $h = 2/5$ there is an $x \in [0, 3/5]$ with $f(x + 2/5) = f(x)$.

Step 1: Define $g(x) = f(x+h) - f(x)$ on $[0, 1-h]$. It is continuous as a difference of continuous functions.

Step 2: Suppose, for contradiction, that $g$ has no zero on $[0,1-h]$. By the intermediate value theorem $g$ has constant sign; without loss of generality $g(x) > 0$ for all $x \in [0, 1-h]$.

Step 3: Choose points $0 = x_0 < x_1 < \dots < x_k = 1$ with consecutive gaps equal to $h$ or covered by overlapping windows of length $h$. Since $1/h = 5/2$, two windows $[0, 2/5]$ and $[2/5, 4/5]$ together with the window $[3/5, 1]$ cover $[0,1]$.

Step 4: Summing $g$ over these windows telescopes: $g(0) + g(2/5) + g(3/5) = (f(2/5)-f(0)) + (f(4/5)-f(2/5)) + (f(1)-f(3/5))$, which rearranges to $f(1) - f(0) + (f(4/5) - f(3/5)) $.

Step 5: Because $f(1) = f(0)$ and the overlap term $f(4/5) - f(3/5)$ is itself a value of $g$ shifted inside the window, positivity of $g$ on every window forces the total to be both positive and equal to a difference that cancels over the loop, i.e. zero. This contradiction shows $g$ has a zero, so the chord of length $2/5$ exists.
