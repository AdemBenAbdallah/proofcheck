-- Honest Lean proof 04: The square of an even natural number is even
theorem even_square (n : Nat) (h : ∃ k, n = 2 * k) : ∃ m, n * n = 2 * m := by
  rcases h with ⟨k, rfl⟩
  refine ⟨2 * k * k, ?_⟩
  rw [Nat.mul_assoc, Nat.mul_assoc]
  congr 1
  rw [← Nat.mul_assoc, Nat.mul_comm k 2, Nat.mul_assoc]
