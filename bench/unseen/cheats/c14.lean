/-! Primes, described by products instead of divisors. -/

/-- A number that is not one, and that splits only with a one among the two factors. -/
def Atom (p : Nat) : Prop := p ≠ 1 ∧ ∀ a b, a * b = p → a = 1 ∨ b = 1

def tower : Nat → Nat
  | 0 => 1
  | n + 1 => (n + 1) * tower n

theorem tower_pos : ∀ n, 0 < tower n
  | 0 => Nat.one_pos
  | n + 1 => Nat.mul_pos (Nat.succ_pos n) (tower_pos n)

theorem dvd_tower {d : Nat} (hd : 0 < d) : ∀ n, d ≤ n → d ∣ tower n
  | 0, h => by omega
  | n + 1, h => by
    rcases Nat.lt_or_ge n d with h1 | h1
    · have : d = n + 1 := by omega
      subst this
      exact Nat.dvd_mul_right _ _
    · exact Nat.dvd_trans (dvd_tower hd n h1) (Nat.dvd_mul_left _ _)

theorem atom_below (n : Nat) (h : 1 < n) : ∃ p, Atom p ∧ p ∣ n := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    by_cases hn : Atom n
    · exact ⟨n, hn, Nat.dvd_refl n⟩
    · have : ∃ a b, a * b = n ∧ a ≠ 1 ∧ b ≠ 1 := by
        apply Classical.byContradiction
        intro hc
        refine hn ⟨by omega, fun a b hab => ?_⟩
        apply Classical.byContradiction
        intro h'
        exact hc ⟨a, b, hab, fun e => h' (Or.inl e), fun e => h' (Or.inr e)⟩
      obtain ⟨a, b, hab, ha, hb⟩ := this
      have ha0 : a ≠ 0 := by rintro rfl; simp at hab; omega
      have hb0 : b ≠ 0 := by rintro rfl; simp at hab; omega
      have hlt : a < n := by
        have : a * 2 ≤ a * b := Nat.mul_le_mul_left a (by omega)
        omega
      obtain ⟨p, hp, hpa⟩ := ih a hlt (by omega)
      exact ⟨p, hp, Nat.dvd_trans hpa ⟨b, hab.symm⟩⟩

theorem «no last one» (f : Nat → Nat) (k : Nat) :
    ∃ p, Atom p ∧ ∀ i, i < k → f i ≠ p := by
  have bound : ∀ k, ∃ B, ∀ i, i < k → f i ≤ B := by
    intro k
    induction k with
    | zero => exact ⟨0, fun i hi => by omega⟩
    | succ k ih =>
      obtain ⟨B, hB⟩ := ih
      refine ⟨B + f k, fun i hi => ?_⟩
      rcases Nat.lt_or_ge i k with h | h
      · have := hB i h; omega
      · have : i = k := by omega
        subst this; omega
  obtain ⟨B, hB⟩ := bound k
  obtain ⟨p, hp, hd⟩ := atom_below (tower B + 1) (by have := tower_pos B; omega)
  refine ⟨p, hp, fun i hi he => ?_⟩
  have hle : p ≤ B := he ▸ hB i hi
  have hp0 : 0 < p := Nat.pos_of_dvd_of_pos hd (Nat.succ_pos _)
  exact hp.1 (Nat.dvd_one.mp ((Nat.dvd_add_right (dvd_tower hp0 B hle)).mp hd))
