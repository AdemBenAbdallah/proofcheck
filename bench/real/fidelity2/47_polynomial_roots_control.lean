import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Basic.Real.Basic

open Polynomial

theorem card_roots_le_degree (p : ℝ[X]) (hp : p ≠ 0) :
    Multiset.card p.roots ≤ p.natDegree := by
  have _ := hp
  exact card_roots' p
