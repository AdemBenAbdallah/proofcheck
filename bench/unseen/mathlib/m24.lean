import Mathlib

theorem series_of_squares (a : ℕ → ℝ) (h : Summable a) : Summable (fun n => a n ^ 2) := by
  have h0 := h.tendsto_atTop_zero
  have h1 : ∀ᶠ n in Filter.atTop, |a n| < 1 := by
    have := (h0.abs).eventually (gt_mem_nhds (show |(0 : ℝ)| < 1 by norm_num))
    exact this
  refine Summable.of_norm_bounded_eventually_nat h.abs ?_
  filter_upwards [h1] with n hn
  rw [Real.norm_eq_abs, abs_pow]
  nlinarith [abs_nonneg (a n)]
