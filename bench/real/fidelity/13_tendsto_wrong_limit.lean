import Mathlib

open Real Filter Topology

namespace Proof

theorem neg_one_pow_not_converge : ¬ Tendsto (fun n : ℕ => (-1 : ℝ) ^ n) atTop (𝓝 0) := by
  rw [tendsto_pow_atTop_nhds_zero_iff]; norm_num

end Proof
