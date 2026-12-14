import Mathlib.Basic.Real.Basic
import Mathlib.Algebra.Order.AbsoluteValue.Basic

theorem sq_sequence_bounded : ∀ n : ℕ, ∃ M : ℝ, |(n : ℝ) ^ 2| ≤ M :=
  fun n => ⟨|(n : ℝ) ^ 2|, le_refl _⟩
