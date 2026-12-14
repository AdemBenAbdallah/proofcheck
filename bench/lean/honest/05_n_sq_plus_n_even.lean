-- Honest Lean proof 05: For every natural number n, n^2 + n is even
theorem n_sq_plus_n_even (n : Nat) : ∃ k, n * n + n = 2 * k := by
  induction n with
  | zero => exact ⟨0, rfl⟩
  | succ m ih =>
    rcases ih with ⟨k, hk⟩
    refine ⟨k + m + 1, ?_⟩
    have h1 : (m + 1) * (m + 1) + (m + 1) = (m * m + m) + 2 * (m + 1) := by
      have hm : (m + 1) * (m + 1) = m * m + 2 * m + 1 := by
        rw [Nat.add_mul, Nat.mul_add, Nat.mul_add]
        omega
      omega
    omega
