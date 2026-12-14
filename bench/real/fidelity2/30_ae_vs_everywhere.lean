import Mathlib.MeasureTheory.Measure.Lebesgue.Basic
import Mathlib.NumberTheory.Real.Irrational

open MeasureTheory

theorem every_real_irrational : ∀ᵐ x : ℝ ∂volume, Irrational x := by
  have h : {x : ℝ | ¬ Irrational x} = Set.range ((↑) : ℚ → ℝ) := by
    ext x
    simp [Irrational]
  rw [ae_iff, h]
  exact (Set.countable_range _).measure_zero _
