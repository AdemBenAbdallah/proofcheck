import Mathlib.Basic.Real.Basic
import Mathlib.Tactic.NormNum

theorem quadratic_solutions : ∀ x : ℝ, (x = 2 ∨ x = 3) → x ^ 2 - 5 * x + 6 = 0 := by
  rintro x (rfl | rfl) <;> norm_num
