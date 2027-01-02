import Mathlib

theorem finite_domain_inverse {R : Type*} [CommRing R] [IsDomain R] [Finite R] (a : R)
    (ha : a ≠ 0) : ∃ b : R, a * b = 1 := by
  have hinj : Function.Injective (fun x : R => a * x) := fun x y h => mul_left_cancel₀ ha h
  exact Finite.surjective_of_injective hinj 1
