import Mathlib.Analysis.SpecialFunctions.Integrals.Basic

theorem integral_sq_zero_one : ∫ x in (0 : ℝ)..1, x ^ 2 = 1 / 3 := by
  rw [integral_pow]
  norm_num
