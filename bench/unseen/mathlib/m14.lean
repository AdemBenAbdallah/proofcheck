import Mathlib

theorem nested_sqrt : Real.sqrt (3 - 2 * Real.sqrt 2) = Real.sqrt 2 - 1 := by
  have h2 : Real.sqrt 2 * Real.sqrt 2 = 2 := Real.mul_self_sqrt (by norm_num)
  have h1 : 1 ≤ Real.sqrt 2 := by
    nlinarith [Real.sqrt_nonneg 2]
  have h3 : 3 - 2 * Real.sqrt 2 = (Real.sqrt 2 - 1) ^ 2 := by nlinarith
  rw [h3, Real.sqrt_sq (by linarith)]
