import Mathlib

open Real Filter Topology

namespace Proof

theorem exists_solution_inv_sub_one : ∃ x : ℝ, 1 / (x - 1) = 0 := ⟨1, by simp⟩

end Proof
