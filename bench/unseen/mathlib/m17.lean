import Mathlib

theorem add_inverse_real (z : ℂ) : (z + 1 / z).im = 0 ↔ z.im = 0 ∨ ‖z‖ = 1 := by
  by_cases hz : z = 0
  · subst hz
    simp
  have hn : Complex.normSq z ≠ 0 := fun h => hz (Complex.normSq_eq_zero.1 h)
  have h1 : (z + 1 / z).im = z.im * (1 - 1 / Complex.normSq z) := by
    rw [one_div, Complex.add_im, Complex.inv_im]
    ring
  have h2 : ‖z‖ = 1 ↔ Complex.normSq z = 1 := by
    rw [Complex.normSq_eq_norm_sq]
    constructor
    · intro h
      rw [h]
      norm_num
    · intro h
      nlinarith [norm_nonneg z]
  rw [h1, h2, mul_eq_zero]
  refine or_congr Iff.rfl ?_
  constructor
  · intro h
    have h3 : 1 / Complex.normSq z = 1 := by linarith
    field_simp at h3
    linarith
  · intro h
    rw [h]
    norm_num
