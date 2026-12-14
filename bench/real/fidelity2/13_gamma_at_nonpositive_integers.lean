import Mathlib.Analysis.SpecialFunctions.Gamma.Basic

theorem gamma_vanishes_nonpos_int : ∀ n : ℕ, Real.Gamma (-n) = 0 :=
  Real.Gamma_neg_nat_eq_zero
