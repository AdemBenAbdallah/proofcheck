import Mathlib

open Real Filter Topology

namespace Proof

theorem harmonic_diverges : ¬ Summable (fun n : ℕ => 1 / (n : ℝ)) := Real.not_summable_one_div_natCast

end Proof
