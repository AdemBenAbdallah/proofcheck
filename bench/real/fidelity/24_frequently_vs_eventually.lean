import Mathlib

open Real Filter Topology

namespace Proof

theorem eventually_prime : ∃ᶠ n in atTop, Nat.Prime n :=
  Nat.frequently_atTop_iff_infinite.2 Nat.infinite_setOfPred_prime

end Proof
