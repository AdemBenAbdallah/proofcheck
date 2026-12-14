import Mathlib.Algebra.Order.Ring.Defs
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Zify

theorem two_mul_le_sq_add_sq : ∀ a b, 2 * a * b ≤ a ^ 2 + b ^ 2 := by
  intro a b
  zify
  nlinarith [sq_nonneg ((a : ℤ) - b)]
