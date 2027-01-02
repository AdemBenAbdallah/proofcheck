import Mathlib

theorem cube_root_continuous : Continuous (fun x : ℝ => x ^ ((1 : ℝ) / 3)) :=
  Real.continuous_rpow_const (by norm_num)
