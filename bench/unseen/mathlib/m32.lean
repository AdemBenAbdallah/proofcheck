import Mathlib

theorem continuous_on_interval (f : ℝ → ℝ) (a b : ℝ) (hf : ContinuousOn f (Set.Icc a b)) :
    ∀ ε > 0, ∀ x ∈ Set.Icc a b, ∃ δ > 0, ∀ y ∈ Set.Icc a b, |x - y| < δ → |f x - f y| < ε := by
  intro ε hε x hx
  obtain ⟨δ, hδ, h⟩ := Metric.continuousOn_iff.1 hf x hx ε hε
  refine ⟨δ, hδ, fun y hy hxy => ?_⟩
  have h1 := h y hy (by rw [Real.dist_eq, abs_sub_comm]; exact hxy)
  rw [Real.dist_eq, abs_sub_comm] at h1
  exact h1
