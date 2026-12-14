import Mathlib

open Real Filter Topology

namespace Proof

theorem gauss_sum : ∀ n : ℕ, ∑ i ∈ Finset.range (n + 1), i = n * (n + 1) / 2 := by
  intro n
  have h := Finset.sum_range_id_mul_two (n + 1)
  rw [Nat.add_sub_cancel, Nat.mul_comm (n + 1) n] at h
  rw [← h, Nat.mul_div_cancel _ (by norm_num)]

end Proof
