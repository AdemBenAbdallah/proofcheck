# Minimum of x^2 + 1/x

Claim: For every real $x > 0$, $x^2 + \dfrac1x \ge \dfrac{3}{\sqrt[3]{4}}$, with equality exactly when $x = 1/\sqrt[3]{2}$.

Step 1: Split the second term: $x^2 + \dfrac1x = x^2 + \dfrac{1}{2x} + \dfrac{1}{2x}$, a sum of three positive numbers.

Step 2: By AM–GM for three positive numbers, $x^2 + \dfrac{1}{2x} + \dfrac{1}{2x} \ge 3\sqrt[3]{x^2 \cdot \dfrac{1}{2x} \cdot \dfrac{1}{2x}} = 3\sqrt[3]{\dfrac14} = \dfrac{3}{\sqrt[3]{4}}$.

Step 3: Equality in AM–GM holds exactly when the three terms are equal: $x^2 = \dfrac{1}{2x}$, i.e. $x^3 = \dfrac12$, i.e. $x = 1/\sqrt[3]{2}$. This $x$ is positive, so the bound is attained there and only there. $\blacksquare$
