import Mathlib

open Real Filter Topology

namespace Proof

theorem dvd_prod_first_n : ∀ n k : ℕ, 1 ≤ k → k ≤ n → k ∣ ∏ i ∈ Finset.range n, i := by
  intro n k _ hkn
  rw [Finset.prod_eq_zero (Finset.mem_range.2 (by omega : 0 < n)) rfl]
  exact dvd_zero k

end Proof
