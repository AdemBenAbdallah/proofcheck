import Mathlib

open Real Filter Topology

namespace Proof

theorem exists_dvd_pow_five_sub : ∃ m : ℤ, ∀ n : ℤ, m ∣ n ^ 5 - n := ⟨1, fun n => one_dvd _⟩

end Proof
