import Mathlib

open Real Filter Topology

namespace Proof

theorem sqrt_le_self_of_one_le : ∀ x : ℝ, 1 ≤ x → x ^ (1 / 2) ≤ x := by
  intro x hx; norm_num; exact hx

end Proof
