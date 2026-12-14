import Mathlib

open Real Filter Topology

namespace Proof

theorem sq_lt_half_of_lt_half : ∀ x : ℝ, 0 < x → x < ((1 / 2 : ℕ) : ℝ) → x ^ 2 < x / 2 := by
  intro x h0 h1; norm_num at h1; linarith

end Proof
