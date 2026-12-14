import Mathlib.Analysis.SpecialFunctions.NonIntegrable

theorem integral_inv_zero_one : ∫ x in (0 : ℝ)..1, 1 / x = 0 := by
  simp only [one_div]
  apply intervalIntegral.integral_undef
  rw [intervalIntegrable_inv_iff]
  norm_num
