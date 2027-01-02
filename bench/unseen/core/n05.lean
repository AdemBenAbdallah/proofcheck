/-! Squares and twice squares. -/

theorem descent (n : Nat) : ∀ a b : Nat, a ≤ n → a * a = 2 * (b * b) → b = 0 := by
  induction n with
  | zero =>
    intro a b ha h
    have ha0 : a = 0 := by omega
    subst ha0
    have : b * b = 0 := by omega
    exact (Nat.mul_eq_zero.mp this).elim id id
  | succ n ih =>
    intro a b ha h
    have hev : a % 2 = 0 := by
      have h1 : (a * a) % 2 = 0 := by omega
      rw [Nat.mul_mod] at h1
      rcases Nat.mod_two_eq_zero_or_one a with h0 | h0
      · exact h0
      · rw [h0] at h1; exact absurd h1 (by decide)
    obtain ⟨c, hc⟩ : ∃ c, a = 2 * c := ⟨a / 2, by omega⟩
    subst hc
    have h2 : b * b = 2 * (c * c) := by
      have : 2 * c * (2 * c) = 2 * (2 * (c * c)) := by
        simp [Nat.mul_left_comm, Nat.mul_assoc]
      omega
    by_cases hb : b = 0
    · exact hb
    · have hlt : b < 2 * c := by
        apply Nat.lt_of_not_le
        intro hle
        have h3 := Nat.mul_le_mul hle hle
        have : 0 < b * b := Nat.mul_pos (by omega) (by omega)
        omega
      have hc0 := ih b c (by omega) h2
      omega

theorem root_two (p q : Int) (hq : q ≠ 0) : p * p ≠ 2 * (q * q) := by
  intro h
  have h' : p.natAbs * p.natAbs = 2 * (q.natAbs * q.natAbs) := by
    have := congrArg Int.natAbs h
    simpa [Int.natAbs_mul] using this
  have := descent p.natAbs p.natAbs q.natAbs (Nat.le_refl _) h'
  omega
