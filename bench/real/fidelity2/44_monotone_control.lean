import Mathlib.Algebra.Order.Floor.Ring
import Mathlib.Algebra.Order.Archimedean.Real.Basic

theorem floor_monotone : Monotone (Int.floor : ℝ → ℤ) :=
  Int.floor_mono
