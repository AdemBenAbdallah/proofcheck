import Mathlib

open Real Filter Topology

namespace Proof

theorem inv_inv_real : ∀ x : ℝ, (x⁻¹)⁻¹ = x := fun x => inv_inv x

end Proof
