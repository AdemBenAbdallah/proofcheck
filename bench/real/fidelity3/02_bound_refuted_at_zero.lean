theorem not_lower_bound : ¬ ∀ x : Rat, 1 ≤ x / x := by
  intro h
  have h0 := h 0
  rw [Rat.div_def, Rat.zero_mul] at h0
  exact absurd h0 (by decide)
