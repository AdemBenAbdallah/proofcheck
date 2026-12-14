import Mathlib

open Real Filter Topology

namespace Proof

theorem integral_inv_neg_one_one : ∫ x in (-1 : ℝ)..1, 1 / x = 0 := by
  simp only [one_div]
  apply intervalIntegral.integral_undef
  rw [intervalIntegrable_inv_iff]
  push Not
  refine ⟨by norm_num, ?_⟩
  rw [Set.uIcc_of_le (by norm_num)]
  constructor <;> norm_num

end Proof
