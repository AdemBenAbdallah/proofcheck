theorem no_ratio_two : ¬ ∃ x : Rat, x / x = 2 := by
  rintro ⟨x, h⟩
  by_cases hx : x = 0
  · subst hx; rw [Rat.div_def, Rat.zero_mul] at h; exact absurd h (by decide)
  · rw [Rat.div_def, Rat.mul_inv_cancel x hx] at h
    exact absurd h (by decide)
