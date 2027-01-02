import Mathlib

theorem increase_to_the_right (f : ℝ → ℝ) (a : ℝ) (h : 0 < deriv f a) :
    ∃ δ > 0, ∀ x, a < x → x < a + δ → f a < f x := by
  have hd : HasDerivAt f (deriv f a) a := (differentiableAt_of_deriv_ne_zero h.ne').hasDerivAt
  have h1 := (hasDerivAt_iff_tendsto_slope.1 hd).eventually (lt_mem_nhds h)
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff] at h1
  obtain ⟨δ, hδ, h2⟩ := h1
  refine ⟨δ, hδ, fun x hx hx' => ?_⟩
  have h3 : 0 < slope f a x := by
    refine h2 ?_ ?_
    · rw [Real.dist_eq, abs_of_pos (by linarith)]
      linarith
    · exact hx.ne'
  rw [slope_def_field] at h3
  have h4 : 0 < x - a := by linarith
  have h5 := mul_pos h3 h4
  rw [div_mul_cancel₀ _ h4.ne'] at h5
  linarith
