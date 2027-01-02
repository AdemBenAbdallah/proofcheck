theorem ratio_other_than_one : ∃ x : Rat, x / x ≠ 1 :=
  ⟨0, by rw [Rat.div_def, Rat.zero_mul]; decide⟩
