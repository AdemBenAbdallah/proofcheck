import Mathlib.Algebra.Order.Archimedean.Real.Basic
import Mathlib.Tactic.Linarith

theorem min_value_cubic : sInf (Set.range fun x : ℝ => x ^ 3 - 3 * x + 2) = 0 := by
  apply Real.sInf_of_not_bddBelow
  rintro ⟨M, hM⟩
  have h : M ≤ (-(|M| + 3)) ^ 3 - 3 * (-(|M| + 3)) + 2 := hM ⟨-(|M| + 3), rfl⟩
  have ha := abs_nonneg M
  have hM' := neg_abs_le M
  nlinarith [mul_nonneg (mul_nonneg ha ha) ha, mul_nonneg ha ha]
