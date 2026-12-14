import Mathlib.Algebra.Field.Basic
import Mathlib.Algebra.Prime.Defs
import Mathlib.Data.Rat.Cast.Order
import Mathlib.Tactic.NormNum

theorem no_prime_between_20_and_30 :
    ¬ ∃ n : ℕ, 20 < n ∧ n < 30 ∧ Prime (n : ℚ) := by
  rintro ⟨n, h1, -, hp⟩
  have hn : (n : ℚ) ≠ 0 := by
    have : (20 : ℚ) < n := by exact_mod_cast h1
    intro h0
    rw [h0] at this
    norm_num at this
  exact hp.not_isUnit (isUnit_iff_ne_zero.mpr hn)
