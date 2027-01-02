import Mathlib

open MeasureTheory Filter in
theorem finitely_many_events {Ω : Type*} [MeasurableSpace Ω] (P : Measure Ω) (A : ℕ → Set Ω)
    (h : ∑' n, P (A n) ≠ ⊤) : P {ω | ∀ N, ∃ n ≥ N, ω ∈ A n} = 0 := by
  have h1 : ∀ᵐ ω ∂P, ∀ᶠ n in atTop, ω ∉ A n := ae_eventually_notMem h
  have h2 : ∀ᵐ ω ∂P, ¬ ∀ N, ∃ n ≥ N, ω ∈ A n := by
    filter_upwards [h1] with ω hω hN
    obtain ⟨N, hN'⟩ := eventually_atTop.1 hω
    obtain ⟨n, hn, hmem⟩ := hN N
    exact hN' n hn hmem
  rw [ae_iff] at h2
  simpa only [not_not] using h2
