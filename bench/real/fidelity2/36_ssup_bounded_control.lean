import Mathlib.Order.ConditionallyCompleteLattice.Basic
import Mathlib.Algebra.Order.Archimedean.Real.Basic
import Mathlib.Tactic.NormNum

theorem sup_Ioo_zero_one : sSup (Set.Ioo (0 : ℝ) 1) = 1 :=
  csSup_Ioo (by norm_num)
