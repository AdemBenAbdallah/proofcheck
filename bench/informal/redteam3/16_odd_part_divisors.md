# Divisibility among n+1 numbers

Claim: Among any $n + 1$ distinct integers chosen from $\{1, 2, \dots, 2n\}$, one of them divides another.

Step 1: Write each chosen number as $m = 2^k o$ with $k \ge 0$ and $o$ odd (the odd part of $m$). Since $o \le m \le 2n$, the odd part lies in $\{1, 3, \dots, 2n - 1\}$, a set of $n$ values.

Step 2: There are $n + 1$ chosen numbers and only $n$ possible odd parts, so by the pigeonhole principle two different chosen numbers $a \ne b$ have the same odd part $o$: $a = 2^i o$, $b = 2^j o$.

Step 3: $a \neq b$ forces $i \neq j$; say $i < j$. Then $b = 2^{j - i} a$, so $a \mid b$. $\blacksquare$
