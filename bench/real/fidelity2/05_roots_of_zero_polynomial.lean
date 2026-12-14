import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Basic.Real.Basic

open Polynomial

theorem zero_poly_no_roots : (0 : ℝ[X]).roots = 0 := roots_zero
