import Mathlib

open Real Filter Topology

namespace Proof

theorem unique_pair_mul_zero_add_le_one : ∃! a : ℕ, ∃! b : ℕ, a * b = 0 ∧ a + b ≤ 1 := by
  refine ⟨1, ⟨0, by simp, fun b hb => by omega⟩, ?_⟩
  rintro a ⟨b, hb, huniq⟩
  rcases Nat.lt_or_ge a 2 with h | h
  · interval_cases a
    · have h0 := huniq 0 (by simp)
      have h1 := huniq 1 (by simp)
      omega
    · rfl
  · omega

end Proof
