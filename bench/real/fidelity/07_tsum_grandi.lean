import Mathlib

open Real Filter Topology

namespace Proof

theorem grandi_series_sum : ∑' n : ℕ, (-1 : ℝ) ^ n = 0 := by
  apply tsum_eq_zero_of_not_summable
  intro hs
  have := (hs.abs).tendsto_atTop_zero
  simp at this

end Proof
