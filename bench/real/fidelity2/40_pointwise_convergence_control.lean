import Mathlib.Analysis.SpecificLimits.Basic

theorem pow_converges_pointwise :
    ∀ ε > 0, ∀ x ∈ Set.Ico (0 : ℝ) 1, ∃ N : ℕ, ∀ n ≥ N, |x ^ n| < ε := by
  intro ε hε x hx
  have h := tendsto_pow_atTop_nhds_zero_of_lt_one hx.1 hx.2
  rw [Metric.tendsto_atTop] at h
  obtain ⟨N, hN⟩ := h ε hε
  exact ⟨N, fun n hn => by simpa [Real.dist_eq] using hN n hn⟩
