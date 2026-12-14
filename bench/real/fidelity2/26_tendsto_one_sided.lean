import Mathlib.Topology.Algebra.Order.Field
import Mathlib.Basic.Real.Basic
import Mathlib.Topology.Instances.Real.Lemmas

open Filter Topology

theorem inv_tendsto_top_at_zero : Tendsto (fun x : ℝ => 1 / x) (𝓝[>] 0) atTop := by
  simpa only [one_div] using tendsto_inv_nhdsGT_zero
