import Mathlib

open Real Filter Topology

namespace Proof

theorem card_primes_lt_29 : ((Finset.range 30).filter Nat.Prime).card = 10 := by decide

end Proof
