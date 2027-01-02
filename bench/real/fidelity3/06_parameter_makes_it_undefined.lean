theorem some_parameter_no_solution : ∃ a : Rat, ¬ ∃ x : Rat, x / a = 1 := by
  refine ⟨0, ?_⟩
  rintro ⟨x, h⟩
  rw [Rat.div_def, Rat.inv_zero, Rat.mul_zero] at h
  exact absurd h (by decide)
