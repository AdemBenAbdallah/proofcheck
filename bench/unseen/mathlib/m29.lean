import Mathlib

theorem integral_log_unit : ∫ x in (0 : ℝ)..1, Real.log x = -1 := by
  rw [integral_log]
  simp
