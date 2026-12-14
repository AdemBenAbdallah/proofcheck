import Mathlib

open Real Filter Topology

namespace Proof

theorem sq_strictMonoOn_nonneg : StrictMonoOn (fun x : ℝ => x ^ 2) (Set.Ioi 0) := by
  intro a ha b hb hab
  simp only [Set.mem_Ioi] at ha hb
  nlinarith

end Proof
