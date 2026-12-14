import Mathlib

open Real Filter Topology

namespace Proof

theorem exists_neg_prime : ∃ p : ℤ, Prime p ∧ p < 0 := ⟨-2, Int.prime_two.neg, by norm_num⟩

end Proof
