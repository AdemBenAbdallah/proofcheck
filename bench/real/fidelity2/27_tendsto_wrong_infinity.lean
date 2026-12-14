import Mathlib.Analysis.SpecialFunctions.Exp

open Filter Topology

theorem exp_tendsto_zero : Tendsto Real.exp atBot (𝓝 0) :=
  Real.tendsto_exp_atBot
