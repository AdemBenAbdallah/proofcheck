/-! A functional equation on whole numbers. -/

theorem shifted_additive (f : Nat → Nat)
    (hf : ∀ m n, f (m + n) = f m + f n + 1) :
    ∀ n, 1 ≤ n → f n + 1 = (f 1 + 1) * n := by
  intro n hn
  induction n with
  | zero => omega
  | succ k ih =>
    by_cases hk : k = 0
    · subst hk
      simp
    · have h1 := ih (by omega)
      have h2 := hf k 1
      rw [Nat.mul_succ, h2]
      omega
