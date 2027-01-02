import Mathlib

open MeasureTheory Filter Topology in
theorem limit_of_random_variables {Ω : Type*} [MeasurableSpace Ω] (P : Measure Ω)
    [IsProbabilityMeasure P] (X : ℕ → Ω → ℝ) (Y : Ω → ℝ)
    (h : TendstoInMeasure P X atTop Y) :
    ∃ k : ℕ → ℕ, StrictMono k ∧ ∀ᵐ ω ∂P, Tendsto (fun n => X (k n) ω) atTop (𝓝 (Y ω)) :=
  h.exists_seq_tendsto_ae
