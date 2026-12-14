import Mathlib.NumberTheory.Padics.PadicVal.Defs

theorem even_with_two_adic_val_zero : ∃ n : ℕ, 2 ∣ n ∧ padicValNat 2 n = 0 :=
  ⟨0, dvd_zero 2, padicValNat_zero_right 2⟩
