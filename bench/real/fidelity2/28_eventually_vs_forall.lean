import Mathlib.Order.Filter.AtTopBot.Basic
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum

theorem cube_lt_two_pow : ∀ᶠ n : ℕ in Filter.atTop, n ^ 3 < 2 ^ n := by
  rw [Filter.eventually_atTop]
  refine ⟨10, fun n hn => ?_⟩
  induction n, hn using Nat.le_induction with
  | base => norm_num
  | succ k hk ih =>
    have h1 : (k + 1) ^ 3 ≤ 2 * k ^ 3 := by
      nlinarith [Nat.mul_le_mul hk hk, Nat.mul_le_mul (Nat.mul_le_mul hk hk) hk,
        Nat.mul_le_mul_right (k * k) hk]
    rw [pow_succ 2 k]
    omega
