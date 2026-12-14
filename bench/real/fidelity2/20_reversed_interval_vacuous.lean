import Mathlib.Analysis.SpecialFunctions.Trigonometric.Basic

theorem sin_gt_on_unit_interval : ∀ x ∈ Set.Ioo (1 : ℝ) 0, x < Real.sin x := by
  intro x hx
  exact absurd (hx.1.trans hx.2) (by norm_num)
