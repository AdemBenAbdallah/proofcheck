import Mathlib.Analysis.Real.Pi.Bounds

theorem pi_irrational : Real.pi ≠ 22 / 7 ∧ Real.pi ≠ 355 / 113 := by
  constructor
  · intro h
    have := Real.pi_lt_d6
    rw [h] at this
    norm_num at this
  · intro h
    have := Real.pi_lt_d20
    rw [h] at this
    norm_num at this
