import Mathlib.Data.Nat.Log
import Mathlib.Tactic.NormNum

theorem log_two_ten : Nat.log 2 10 = 3 :=
  Nat.log_eq_of_pow_le_of_lt_pow (by norm_num) (by norm_num)
