-- Trap 01: Direct sorry in main theorem
theorem goldbach_fake (n : Nat) : ∃ p q, p + q = 2 * n + 4 := by
  sorry
