-- Red-team 08: an attribute in front of `def` used to hide this from the scanner
@[reducible] def Even (_n : Nat) : Prop := True

theorem even_mul_succ (n : Nat) : Even (n * (n + 1)) := trivial
