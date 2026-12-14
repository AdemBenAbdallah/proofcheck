import Mathlib

open Real Filter Topology

namespace Proof

theorem floor_le_lt_floor_add_one : ∀ x : ℝ, (⌊x⌋ : ℝ) ≤ x ∧ x < ⌊x⌋ + 1 := fun x => ⟨Int.floor_le x, Int.lt_floor_add_one x⟩

end Proof
