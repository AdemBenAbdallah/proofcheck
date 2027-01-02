import Mathlib

open Polynomial in
theorem number_of_roots (p : ℂ[X]) : Multiset.card p.roots = p.natDegree := by
  exact IsAlgClosed.card_roots_eq_natDegree
