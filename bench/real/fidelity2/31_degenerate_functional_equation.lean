import Mathlib.Analysis.SpecialFunctions.Pow.Real

theorem exp_functional_equation (f : ℝ → ℝ) (hmul : ∀ x y, f (x + y) = f x * f y)
    (h0 : f 0 = 2) : ∀ x : ℝ, f x = (2 : ℝ) ^ x := by
  exfalso
  have h := hmul 0 0
  rw [add_zero, h0] at h
  norm_num at h
