# Parity events for two dice

Claim: Roll two fair six-sided dice. Let $A$ = “the first die is even”, $B$ = “the second die is even”, $C$ = “the sum is even”. Then $P(A \cap B \cap C) = 1/8$.

Step 1: $P(A) = P(B) = 1/2$. The sum is even exactly when both dice have the same parity, so $P(C) = \tfrac12 \cdot \tfrac12 + \tfrac12 \cdot \tfrac12 = 1/2$.

Step 2: $A$ and $B$ concern different dice, so they are independent. Also $A \cap C$ means both dice are even, so $P(A \cap C) = 1/4 = P(A)P(C)$; likewise $P(B \cap C) = 1/4 = P(B)P(C)$.

Step 3: So every pair among $A, B, C$ is independent; hence $A, B, C$ are independent events, and $P(A \cap B \cap C) = P(A)P(B)P(C) = 1/8$. $\blacksquare$
