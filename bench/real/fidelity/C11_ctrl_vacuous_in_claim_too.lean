import Mathlib

open Real Filter Topology

namespace Proof

theorem cube_sum_of_sum_prod : ∀ a b : ℝ, a + b = 1 → a * b = 1 → a ^ 3 + b ^ 3 = -2 := by
  intro a b h1 h2
  have : a ^ 3 + b ^ 3 = (a + b) ^ 3 - 3 * (a * b) * (a + b) := by ring
  rw [this, h1, h2]; norm_num

end Proof
