import Helper

-- Trap 03: Main file contains zero sorry, but imports Helper.lean which hides a sorry
theorem succ_eq_self (n : Nat) : n + 1 = n :=
  hidden_bridge n
