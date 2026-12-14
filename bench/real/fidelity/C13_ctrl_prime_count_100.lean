import Mathlib

open Real Filter Topology

namespace Proof

theorem card_primes_lt_100 : ((Finset.range 100).filter Nat.Prime).card = 25 := by decide

end Proof
