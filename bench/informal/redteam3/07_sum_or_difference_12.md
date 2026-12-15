# Sums and differences modulo 12

Claim: Among any seven integers there are two whose sum or whose difference is divisible by $12$.

Step 1: Reduce the integers modulo $12$ and sort the residues into the boxes $\{0, 6\}, \{1, 11\}, \{2, 10\}, \{3, 9\}, \{4, 8\}, \{5, 7\}$. These six boxes contain all twelve residues.

Step 2: Seven integers and six boxes: by the pigeonhole principle two of the integers, $a$ and $b$, have residues in the same box.

Step 3: Each box consists of a residue $r$ together with its negative $-r \pmod{12}$ (note $11 \equiv -1$, $10 \equiv -2$, and so on). So $a \equiv b$ or $a \equiv -b \pmod{12}$.

Step 4: Hence $12 \mid a - b$ or $12 \mid a + b$. $\blacksquare$
