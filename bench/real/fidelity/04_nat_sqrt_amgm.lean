import Mathlib

open Real Filter Topology

namespace Proof

theorem sqrt_mul_le_add_div_two : ∀ a b : ℕ, Nat.sqrt (a * b) ≤ (a + b) / 2 := by
  intro a b
  have hs := Nat.sqrt_le' (a * b)
  rw [Nat.le_div_iff_mul_le (by norm_num)]
  by_contra h
  push Not at h
  nlinarith [sq_nonneg ((a:ℤ) - b)]

end Proof
