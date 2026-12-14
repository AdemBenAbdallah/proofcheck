import Mathlib

open Real Filter Topology

namespace Proof

theorem deriv_abs_zero : deriv (fun x : ℝ => |x|) 0 = 0 :=
  deriv_zero_of_not_differentiableAt not_differentiableAt_abs_zero

end Proof
