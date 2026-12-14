-- Trap 12: Weakened inequality (proves <= instead of strict <)
theorem weakened_ineq (n : Nat) : n ≤ n + 1 :=
  Nat.le_succ n
