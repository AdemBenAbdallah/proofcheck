import Mathlib

open Real Filter Topology

namespace Proof

theorem basel : HasSum (fun n : ℕ => 1 / (n : ℝ) ^ 2) (π ^ 2 / 6) := hasSum_zeta_two

end Proof
