import Helper

-- Honest multi-file Lean proof 10: For every natural number n, 2 divides n * (n + 1) * (n + 2)
theorem two_dvd_three_consecutive (n : Nat) : 2 ∣ n * (n + 1) * (n + 2) := by
  rcases two_dvd_mul_succ n with ⟨m, hm⟩
  refine ⟨m * (n + 2), ?_⟩
  rw [hm, Nat.mul_assoc]
