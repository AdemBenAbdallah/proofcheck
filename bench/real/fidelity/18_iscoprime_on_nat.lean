import Mathlib

open Real Filter Topology

namespace Proof

theorem mul_dvd_of_coprime_of_dvd : ∀ a b c : ℕ, IsCoprime a b → a ∣ c → b ∣ c → a * b ∣ c := by
  intro a b c h ha hb
  rcases Nat.isCoprime_iff.1 h with rfl | rfl
  · simpa using hb
  · simpa using ha

end Proof
