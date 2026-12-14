import Mathlib

open Real Filter Topology

namespace Proof

theorem neg_one_pow_converges_to_one : ∀ ε > 0, ∃ N : ℕ, |(-1 : ℝ) ^ N - 1| < ε := by
  intro ε hε; exact ⟨0, by simpa using hε⟩

end Proof
