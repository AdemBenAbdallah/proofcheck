import Mathlib

theorem integral_of_odd (f : ℝ → ℝ) (hf : ∀ x, f (-x) = -f x) (a : ℝ) :
    ∫ x in (-a)..a, f x = 0 := by
  have h1 : ∫ x in (-a)..a, f (-x) = ∫ x in (-a)..a, f x := by
    rw [intervalIntegral.integral_comp_neg, neg_neg]
  have h2 : ∫ x in (-a)..a, f (-x) = -∫ x in (-a)..a, f x := by
    simp only [hf, intervalIntegral.integral_neg]
  linarith
