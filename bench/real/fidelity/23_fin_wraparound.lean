import Mathlib

open Real Filter Topology

namespace Proof

theorem succ_mem_range_ten : ∀ i : Fin 10, ∃ j : Fin 10, j = i + 1 := fun i => ⟨i + 1, rfl⟩

end Proof
