import Mathlib

open Polynomial in
theorem degree_of_derivative (p : ℚ[X]) : (derivative p).natDegree = p.natDegree - 1 := by
  exact Polynomial.natDegree_derivative p
