import Mathlib

open Filter Topology in
theorem value_from_limit (f : ℝ → ℝ) (a L : ℝ) (h : Tendsto f (𝓝 a) (𝓝 L)) : f a = L :=
  tendsto_nhds_unique (tendsto_pure_nhds f a) (h.mono_left (pure_le_nhds a))
