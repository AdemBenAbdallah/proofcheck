import Mathlib

open Real Filter Topology

namespace Proof

theorem unique_solution_div_eq : ∃! x : ℝ, x / (x - 1) = 1 / (x - 1) := by
  refine ⟨1, by simp, ?_⟩
  intro y hy
  by_contra hne
  have h : y - 1 ≠ 0 := sub_ne_zero.2 hne
  rw [div_left_inj' h] at hy
  exact hne hy

end Proof
