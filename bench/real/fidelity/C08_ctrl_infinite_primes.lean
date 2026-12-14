import Mathlib

open Real Filter Topology

namespace Proof

theorem infinite_primes : {p : ℕ | p.Prime}.Infinite := Nat.infinite_setOfPred_prime

end Proof
