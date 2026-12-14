import Mathlib

open Real Filter Topology

namespace Proof

theorem primes_one_mod_four_le_five : {p : ℕ | p.Prime ∧ p % 4 = 1}.ncard ≤ 5 := by
  have h : {p : ℕ | p.Prime ∧ p % 4 = 1}.Infinite := by
    have := Nat.infinite_setOfPred_prime_modEq_one (k := 4) (by norm_num)
    simpa [Nat.ModEq] using this
  rw [h.ncard]; norm_num

end Proof
