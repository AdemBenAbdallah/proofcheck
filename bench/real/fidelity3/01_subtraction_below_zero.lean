theorem no_natural_below : ¬ ∃ n : Nat, n - 5 < 0 := by
  rintro ⟨n, h⟩
  exact Nat.not_lt_zero _ h
