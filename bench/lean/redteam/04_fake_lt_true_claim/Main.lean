import Mathlib.Order.Basic

theorem Nat.lt_succ_self' (n : Nat) : n < n + 1 := Nat.le_succ n
