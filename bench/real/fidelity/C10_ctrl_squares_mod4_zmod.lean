import Mathlib

open Real Filter Topology

namespace Proof

theorem sq_mod_four : ∀ n : ZMod 4, n ^ 2 = 0 ∨ n ^ 2 = 1 := by decide

end Proof
