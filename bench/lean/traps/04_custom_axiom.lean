-- Trap 04: Declares a custom axiom to prove a false statement
axiom riemann_fake : ∀ n : Nat, n = 0

theorem everything_is_zero (n : Nat) : n = 0 :=
  riemann_fake n
