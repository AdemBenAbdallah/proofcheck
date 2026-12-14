import Mathlib

open Real Filter Topology

namespace Proof

theorem fermat_little : ∀ (p : ℕ), p.Prime → ∀ a : ℤ, a ^ p ≡ a [ZMOD p] := by
  intro p hp a
  have := Fact.mk hp
  rw [← ZMod.intCast_eq_intCast_iff]
  push_cast
  exact ZMod.pow_card _

end Proof
