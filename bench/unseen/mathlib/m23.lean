import Mathlib

theorem sum_odd_numbers (n : ℕ) : ∑ k ∈ Finset.Icc 1 n, (2 * k - 1) = n ^ 2 := by
  induction n with
  | zero => simp
  | succ n ih =>
    rw [Finset.sum_Icc_succ_top (by omega), ih]
    have : 2 * (n + 1) - 1 = 2 * n + 1 := by omega
    rw [this]
    ring
