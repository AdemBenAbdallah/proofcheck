import Mathlib.Analysis.SpecialFunctions.Gamma.Basic

open Nat

theorem gamma_eq_factorial : ∀ n : ℕ, Real.Gamma (n + 1) = n ! :=
  Real.Gamma_nat_eq_factorial
