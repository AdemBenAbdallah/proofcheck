import Mathlib

open Real Filter Topology

namespace Proof

theorem sub_add_sub_eq_dist : ∀ a b : ℕ, (a - b) + (b - a) = max a b - min a b := by
  intro a b; omega

end Proof
