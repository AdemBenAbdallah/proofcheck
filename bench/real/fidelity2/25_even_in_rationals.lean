import Mathlib.Algebra.Group.Even
import Mathlib.Data.Rat.Cast.Defs
import Mathlib.Tactic.Ring

theorem sq_add_self_add_one_even : ∀ n : ℤ, Even ((n : ℚ) ^ 2 + n + 1) := by
  intro n
  exact ⟨((n : ℚ) ^ 2 + n + 1) / 2, by ring⟩
