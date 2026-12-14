import Mathlib.Algebra.Order.Archimedean.Real.Basic
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp

theorem sup_sq_div_succ_le_one :
    sSup (Set.range fun n : ℕ => (n : ℝ) ^ 2 / (n + 1)) ≤ 1 := by
  rw [Real.sSup_of_not_bddAbove]
  · norm_num
  · rintro ⟨M, hM⟩
    obtain ⟨n, hn⟩ := exists_nat_gt (M + 1)
    have h : (n : ℝ) ^ 2 / (n + 1) ≤ M := hM ⟨n, rfl⟩
    have hn0 : (0 : ℝ) < n + 1 := by positivity
    have hlow : (n : ℝ) - 1 ≤ (n : ℝ) ^ 2 / (n + 1) := by
      rw [le_div_iff₀ hn0]; nlinarith
    linarith
