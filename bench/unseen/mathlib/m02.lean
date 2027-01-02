import Mathlib

theorem deriv_at_local_max (f : ℝ → ℝ) (c : ℝ) (h : IsLocalMax f c) : deriv f c = 0 :=
  h.deriv_eq_zero
