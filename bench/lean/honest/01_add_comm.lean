-- Honest Lean proof 01: Commutativity of natural number addition
theorem add_comm_nat (a b : Nat) : a + b = b + a :=
  Nat.add_comm a b
