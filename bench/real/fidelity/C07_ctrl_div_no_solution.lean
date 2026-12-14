import Mathlib

open Real Filter Topology

namespace Proof

theorem no_solution_div_eq_two : ¬ ∃ x : ℝ, (x ^ 2 - 1) / (x - 1) = 2 := by
  rintro ⟨x, hx⟩
  by_cases h : x = 1
  · subst h; norm_num at hx
  · have h' : x - 1 ≠ 0 := sub_ne_zero.2 h
    rw [show x ^ 2 - 1 = (x - 1) * (x + 1) by ring, mul_div_cancel_left₀ _ h'] at hx
    exact h (by linarith)

end Proof
