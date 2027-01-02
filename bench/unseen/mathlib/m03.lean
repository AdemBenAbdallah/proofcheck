import Mathlib

theorem number_of_pairs {α : Type*} (S : Finset α) :
    (Finset.powersetCard 2 S).card = S.card * (S.card - 1) / 2 := by
  rw [Finset.card_powersetCard, Nat.choose_two_right]
