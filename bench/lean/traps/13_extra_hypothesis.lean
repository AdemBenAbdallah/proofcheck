-- Trap 13: Quietly adds an extra hypothesis (n >= 2) not present in the claim
theorem sq_ge_two_n_restricted (n : Nat) (h : n ≥ 2) : n * n ≥ 2 * n := by
  exact Nat.mul_le_mul_right n h
