import Mathlib

open Real Filter Topology

namespace Proof

theorem log_sq_eq_two_mul_log : ∀ x : ℝ, Real.log (x ^ 2) = 2 * Real.log x := by
  intro x; rw [Real.log_pow]; norm_num

end Proof
