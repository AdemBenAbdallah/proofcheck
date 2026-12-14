import Mathlib

open Real Filter Topology

namespace Proof

theorem sub_add_cancel_of_le : ∀ a b : ℕ, b ≤ a → (a - b) + b = a := fun _ _ h => Nat.sub_add_cancel h

end Proof
