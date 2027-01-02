/-! Prime numbers. -/

def IsPrime (p : Nat) : Prop := p ≠ 1 ∧ ∀ d, d ∣ p → d = 1 ∨ d = p

def fact : Nat → Nat
  | 0 => 1
  | n + 1 => (n + 1) * fact n

theorem fact_pos (n : Nat) : 0 < fact n := by
  induction n with
  | zero => decide
  | succ n ih => exact Nat.mul_pos (Nat.succ_pos n) ih

theorem dvd_fact (d n : Nat) (h0 : 0 < d) (h : d ≤ n) : d ∣ fact n := by
  induction n with
  | zero => omega
  | succ n ih =>
    by_cases hd : d = n + 1
    · subst hd; exact Nat.dvd_mul_right _ _
    · exact Nat.dvd_trans (ih (by omega)) (Nat.dvd_mul_left _ _)

theorem prime_factor (n : Nat) : n ≠ 1 → 0 < n → ∃ p, IsPrime p ∧ p ∣ n := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    intro h1 h0
    by_cases h : ∀ d, d ∣ n → d = 1 ∨ d = n
    · exact ⟨n, ⟨h1, h⟩, Nat.dvd_refl n⟩
    · simp only [Classical.not_forall, not_or] at h
      obtain ⟨d, hd, hd1, hdn⟩ := h
      have hle := Nat.le_of_dvd h0 hd
      have hpos := Nat.pos_of_dvd_of_pos hd h0
      obtain ⟨p, hp, hpd⟩ := ih d (by omega) hd1 hpos
      exact ⟨p, hp, Nat.dvd_trans hpd hd⟩

theorem beyond (n : Nat) : ∃ p, n < p ∧ IsPrime p := by
  have hf := fact_pos n
  obtain ⟨p, hp, hd⟩ := prime_factor (fact n + 1) (by omega) (by omega)
  refine ⟨p, ?_, hp⟩
  apply Nat.lt_of_not_le
  intro hle
  have hpos := Nat.pos_of_dvd_of_pos hd (by omega)
  have h1 : p ∣ 1 := (Nat.dvd_add_right (dvd_fact p n hpos hle)).mp hd
  exact hp.1 (Nat.dvd_one.mp h1)
