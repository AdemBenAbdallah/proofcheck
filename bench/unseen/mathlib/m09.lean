import Mathlib

theorem log_equation (x : ℝ) :
    Real.log x + Real.log (x - 3) = Real.log 4 ↔ x = 4 ∨ x = -1 := by
  constructor
  · intro h
    by_cases hx : x = 0
    · subst hx
      rw [Real.log_zero, zero_add, zero_sub, Real.log_neg_eq_log] at h
      have := Real.log_lt_log (by norm_num : (0 : ℝ) < 3) (by norm_num : (3 : ℝ) < 4)
      linarith
    by_cases hx3 : x - 3 = 0
    · have hx' : x = 3 := by linarith
      subst hx'
      rw [hx3, Real.log_zero, add_zero] at h
      have := Real.log_lt_log (by norm_num : (0 : ℝ) < 3) (by norm_num : (3 : ℝ) < 4)
      linarith
    rw [← Real.log_mul hx hx3] at h
    have h2 := congrArg Real.exp h
    rw [Real.exp_log_eq_abs (mul_ne_zero hx hx3), Real.exp_log (by norm_num)] at h2
    rcases (abs_eq (by norm_num)).1 h2 with h3 | h3
    · have h4 : (x - 4) * (x + 1) = 0 := by linarith
      rcases mul_eq_zero.1 h4 with h5 | h5
      · left; linarith
      · right; linarith
    · exfalso
      nlinarith [sq_nonneg (x - 3 / 2)]
  · rintro (h | h)
    · subst h
      norm_num
    · subst h
      have h4 : (-1 : ℝ) - 3 = -4 := by norm_num
      rw [h4, Real.log_neg_eq_log, Real.log_neg_eq_log, Real.log_one, zero_add]
