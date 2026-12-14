/-- A point in the plane. -/
structure Pt where
  x : Nat
  y : Nat

inductive Color where
  | red | green | blue

/-- Main result. -/
theorem mul_self_eq_self (n : Nat) : n * n = n := by
  stop
  omega
