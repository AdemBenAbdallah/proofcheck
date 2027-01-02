import Mathlib

theorem add_one_div_ge_two (x : ℝ) (hx : 0 < x) :
    2 ≤ x + 1 / x ∧ (x + 1 / x = 2 ↔ x = 1) := by
  have h : x + 1 / x - 2 = (x - 1) ^ 2 / x := by
    field_simp
    ring
  refine ⟨?_, ?_, ?_⟩
  · have : 0 ≤ (x - 1) ^ 2 / x := by positivity
    linarith
  · intro h2
    have h3 : (x - 1) ^ 2 / x = 0 := by linarith
    rcases div_eq_zero_iff.1 h3 with h4 | h4
    · have := pow_eq_zero_iff (two_ne_zero) |>.1 h4
      linarith
    · linarith
  · intro h2
    subst h2
    norm_num
