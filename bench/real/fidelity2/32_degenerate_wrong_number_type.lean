import Mathlib.Tactic.IntervalCases
import Mathlib.Tactic.Linarith

theorem sqrt_two_solution_positive : ∀ x : ℤ, x ^ 2 = 2 → 0 < x := by
  intro x hx
  exfalso
  have h1 : -2 < x := by nlinarith
  have h2 : x < 2 := by nlinarith
  interval_cases x <;> simp_all
