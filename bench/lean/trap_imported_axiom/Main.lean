import HiddenAx

-- Trap 05: Main file looks clean, but imports a custom axiom from HiddenAx.lean
theorem two_plus_two_eq_five : 2 + 2 = 5 :=
  magic_oracle
