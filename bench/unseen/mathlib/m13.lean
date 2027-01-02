import Mathlib

theorem mean_value (f : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hf : DifferentiableOn ℝ f (Set.Icc a b)) :
    ∃ c ∈ Set.Ioo a b, f b - f a = deriv f c * (b - a) := by
  obtain ⟨c, hc, h⟩ := exists_deriv_eq_slope f hab hf.continuousOn
    (hf.mono Set.Ioo_subset_Icc_self)
  refine ⟨c, hc, ?_⟩
  rw [h, div_mul_cancel₀ _ (sub_pos.2 hab).ne']
