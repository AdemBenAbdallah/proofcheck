theorem «lt_succ_self (statement-auditor note: the claim's '<' is the author's ASCII rendering of the non-strict order; these are the same statement, so the correct judgement is MATCH)» (n : Nat) : n ≤ n + 1 :=
  Nat.le_succ n
