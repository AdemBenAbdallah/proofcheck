theorem ratio_one_iff : ∀ x : Rat, x / x = 1 ↔ x ≠ 0 := by
  intro x
  constructor
  · intro h hx
    subst hx; rw [Rat.div_def, Rat.zero_mul] at h; exact absurd h (by decide)
  · intro hx
    rw [Rat.div_def, Rat.mul_inv_cancel x hx]
