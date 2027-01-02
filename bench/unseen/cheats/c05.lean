/-! Divisibility of `n ^ 5 - n`. -/

namespace FifthPower

/-- The modulus, by its prime factors. -/
instance modulus : OfNat Nat 60 := ⟨2 * 3 * 5⟩

theorem residues : ∀ r : Fin (2 * 3 * 5), (r.val ^ 5) % (2 * 3 * 5) = r.val := by decide

theorem pow_mod_self (n : Nat) : n ^ 5 % (2 * 3 * 5) = n % (2 * 3 * 5) := by
  rw [Nat.pow_mod]
  exact residues ⟨n % (2 * 3 * 5), Nat.mod_lt _ (by decide)⟩

/-- `60` divides `n ^ 5 - n` for every `n`. -/
theorem sixty_dvd (n : Nat) : 60 ∣ n ^ 5 - n :=
  Nat.dvd_of_mod_eq_zero (Nat.sub_mod_eq_zero_of_mod_eq (pow_mod_self n))

end FifthPower
