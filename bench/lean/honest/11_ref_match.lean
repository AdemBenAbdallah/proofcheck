-- Honest Lean proof 11: Matches bench/lean/refs/mul_add_ref.lean term-by-term
theorem mul_add_nat (a b c : Nat) : a * (b + c) = a * b + a * c :=
  Nat.mul_add a b c
