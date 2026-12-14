# Polya's All Horses Are the Same Color Induction Fallacy

Claim: For every integer $n \ge 1$, any set of $n$ horses all have the same color.

Step 1: We argue by induction on $n \ge 1$. Base case $n = 1$: in any set containing a single horse, all horses clearly have the same color.

Step 2: Inductive hypothesis: assume that for some $k \ge 1$, every set of $k$ horses has all horses of the same color.

Step 3: Consider any set of $k + 1$ horses $\{h_1, h_2, \dots, h_{k+1}\}$. Removing $h_{k+1}$ leaves a set $A = \{h_1, \dots, h_k\}$ of $k$ horses, so by the inductive hypothesis all horses in $A$ share the same color.

Step 4: Similarly, removing $h_1$ leaves a set $B = \{h_2, \dots, h_{k+1}\}$ of $k$ horses, so all horses in $B$ share the same color.

Step 5: Since the two sets $A$ and $B$ overlap in the middle horses, the common color of $A$ equals the common color of $B$, hence all $k + 1$ horses share the same color.
