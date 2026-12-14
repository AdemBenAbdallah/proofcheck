import Mathlib

open Real Filter Topology

namespace Proof

theorem one_add_inv_pow_lt_three : ∀ n : ℕ, 0 < n → (1 + 1 / n) ^ n < 3 := by
  intro n hn
  rcases Nat.lt_or_ge n 2 with h | h
  · interval_cases n; norm_num
  · rw [Nat.div_eq_of_lt (by omega : 1 < n)]; simp

end Proof
