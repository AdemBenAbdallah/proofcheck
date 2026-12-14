import Mathlib

open Real Filter Topology

namespace Proof

theorem cbrt_neg_eight : (-8 : ℝ) ^ ((1 : ℝ) / 3) = 1 := by
  rw [Real.rpow_def_of_neg (by norm_num)]
  have h8 : Real.log (-8) = 3 * Real.log 2 := by
    rw [Real.log_neg_eq_log, show (8:ℝ) = 2 ^ 3 by norm_num, Real.log_pow]; push_cast; ring
  rw [h8, show 3 * Real.log 2 * (1 / 3) = Real.log 2 by ring, Real.exp_log (by norm_num),
    show (1:ℝ) / 3 * π = π / 3 by ring, Real.cos_pi_div_three]
  norm_num

end Proof
