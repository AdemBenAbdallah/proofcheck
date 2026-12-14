import Mathlib

open Real Filter Topology

namespace Proof

theorem sum_inv_sq_lt_two : ∀ n : ℕ, 0 < n → (∑ k ∈ Finset.Icc 1 n, ((1 / k ^ 2 : ℕ) : ℝ)) < 2 := by
  have key : ∀ n : ℕ, ∑ k ∈ Finset.Icc 1 n, (1 / k ^ 2 : ℕ) ≤ 1 := by
    intro n
    induction n with
    | zero => simp
    | succ m ih =>
      rw [Finset.sum_Icc_succ_top (by omega)]
      rcases Nat.eq_zero_or_pos m with rfl | hm
      · simp
      · have : 1 / (m + 1) ^ 2 = 0 := Nat.div_eq_of_lt (by nlinarith)
        omega
  intro n _
  rw [← Nat.cast_sum]
  have := key n
  have h2 : ((∑ k ∈ Finset.Icc 1 n, (1 / k ^ 2 : ℕ) : ℕ) : ℝ) ≤ 1 := by exact_mod_cast this
  linarith

end Proof
