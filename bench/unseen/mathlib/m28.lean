import Mathlib

theorem card_eq_card_pairs (X : Type*) (h : Nat.card (X × X) = Nat.card X) :
    Nat.card X ≤ 1 := by
  rw [Nat.card_prod] at h
  by_contra hc
  have : 1 < Nat.card X := by omega
  nlinarith
