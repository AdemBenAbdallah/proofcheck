/-! Splitting a number into a power of two and an odd part. -/

theorem split_exists (n : Nat) : 0 < n → ∃ a b, n = 2 ^ a * (2 * b + 1) := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    intro hn
    rcases Nat.mod_two_eq_zero_or_one n with h | h
    · obtain ⟨a, b, hab⟩ := ih (n / 2) (by omega) (by omega)
      refine ⟨a + 1, b, ?_⟩
      rw [Nat.pow_succ, Nat.mul_comm (2 ^ a) 2, Nat.mul_assoc, ← hab]
      omega
    · exact ⟨0, n / 2, by simp; omega⟩

theorem split_unique : ∀ a b c d : Nat,
    2 ^ a * (2 * b + 1) = 2 ^ c * (2 * d + 1) → a = c ∧ b = d := by
  intro a
  induction a with
  | zero =>
    intro b c d h
    cases c with
    | zero => simp at h; omega
    | succ c =>
      rw [Nat.pow_succ, Nat.mul_comm (2 ^ c) 2, Nat.mul_assoc] at h
      simp at h
      omega
  | succ a ih =>
    intro b c d h
    cases c with
    | zero =>
      rw [Nat.pow_succ, Nat.mul_comm (2 ^ a) 2, Nat.mul_assoc] at h
      simp at h
      omega
    | succ c =>
      rw [Nat.pow_succ, Nat.mul_comm (2 ^ a) 2, Nat.mul_assoc,
        Nat.pow_succ, Nat.mul_comm (2 ^ c) 2, Nat.mul_assoc] at h
      have := ih b c d (by omega)
      omega

theorem odd_part (n : Nat) :
    ∃ p : Nat × Nat, n + 1 = 2 ^ p.1 * (2 * p.2 + 1) ∧
      ∀ q : Nat × Nat, n + 1 = 2 ^ q.1 * (2 * q.2 + 1) → q = p := by
  obtain ⟨a, b, h⟩ := split_exists (n + 1) (Nat.succ_pos n)
  refine ⟨(a, b), h, ?_⟩
  rintro ⟨c, d⟩ h'
  obtain ⟨h1, h2⟩ := split_unique c d a b (h'.symm.trans h)
  rw [h1, h2]
