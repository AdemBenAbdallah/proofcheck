import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Basic.Real.Basic

open Polynomial

theorem infinitely_many_roots_degree_zero (p : ℝ[X])
    (h : Set.Infinite {x : ℝ | p.IsRoot x}) : p.natDegree = 0 := by
  rw [p.eq_zero_of_infinite_isRoot h, natDegree_zero]
