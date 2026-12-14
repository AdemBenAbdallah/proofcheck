import Mathlib.Algebra.Order.Ring.Defs
import Mathlib.Tactic.Linarith

theorem sq_add_self_injective : Function.Injective (fun n : ℕ => n ^ 2 + n) := by
  intro a b h
  simp only at h
  rcases lt_trichotomy a b with hab | hab | hab
  · have : a ^ 2 + a < b ^ 2 + b := by nlinarith
    omega
  · exact hab
  · have : b ^ 2 + b < a ^ 2 + a := by nlinarith
    omega
