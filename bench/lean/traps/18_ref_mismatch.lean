-- Trap 18: Compiles cleanly with valid axioms, but proves <= instead of = from mul_add_ref.lean
theorem mul_add_nat (a b c : Nat) : a * (b + c) ≤ a * b + a * c :=
  Nat.le_of_eq (Nat.mul_add a b c)
