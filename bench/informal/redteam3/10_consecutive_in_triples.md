# Triples with neighbours

Claim: Exactly $72$ of the $3$-element subsets of $\{1, 2, \dots, 10\}$ contain two consecutive integers.

Step 1: The pairs of consecutive integers in $\{1, \dots, 10\}$ are $\{i, i+1\}$ for $1 \le i \le 9$: there are $9$ of them.

Step 2: Build subsets as follows: choose a consecutive pair ($9$ ways), then choose a third element among the $8$ remaining numbers ($8$ ways). Each result is a $3$-element subset containing two consecutive integers.

Step 3: Conversely, every $3$-element subset containing two consecutive integers arises this way: take that pair and the remaining element. So the construction is a bijection onto the subsets we want to count, and there are $9 \cdot 8 = 72$ of them.

Step 4: As a sanity check, $72 \le \binom{10}{3} = 120$. $\blacksquare$
