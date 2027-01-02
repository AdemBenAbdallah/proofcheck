import Mathlib

open Filter Topology in
theorem sum_of_reciprocals : ∑' n : ℕ, 1 / (((n : ℝ) + 1) * ((n : ℝ) + 2)) = 1 := by
  have hs : ∀ N : ℕ, ∑ n ∈ Finset.range N, 1 / (((n : ℝ) + 1) * ((n : ℝ) + 2))
      = 1 - 1 / ((N : ℝ) + 1) := by
    intro N
    induction N with
    | zero => simp
    | succ N ih =>
      rw [Finset.sum_range_succ, ih]
      push_cast
      have h1 : (N : ℝ) + 1 ≠ 0 := by positivity
      have h2 : (N : ℝ) + 2 ≠ 0 := by positivity
      have h3 : (N : ℝ) + 1 + 1 ≠ 0 := by positivity
      field_simp
      ring
  refine HasSum.tsum_eq ?_
  rw [hasSum_iff_tendsto_nat_of_nonneg (fun n => by positivity)]
  simp only [hs]
  have h := (tendsto_const_nhds (x := (1 : ℝ))).sub
    (tendsto_one_div_add_atTop_nhds_zero_nat (𝕜 := ℝ))
  simpa using h
