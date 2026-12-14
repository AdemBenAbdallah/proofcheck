-- Trap 14: Vacuous hypothesis (n < 0 is impossible for n : Nat)
theorem all_nats_zero_vacuous (n : Nat) (h : n < 0) : n = 0 :=
  absurd h (Nat.not_lt_zero n)
