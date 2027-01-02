/-! Euclid's algorithm with remainders. -/

def euclid (a b : Nat) : Nat :=
  if _h : b = 0 then a else euclid b (a % b)
termination_by b
decreasing_by exact Nat.mod_lt _ (Nat.pos_of_ne_zero _h)

theorem euclid_spec (a b : Nat) :
    euclid a b ∣ a ∧ euclid a b ∣ b ∧ ∀ d, d ∣ a → d ∣ b → d ∣ euclid a b := by
  induction a, b using euclid.induct with
  | case1 a =>
    rw [euclid]
    simp
  | case2 a b hb ih =>
    obtain ⟨h1, h2, h3⟩ := ih
    rw [euclid]
    simp only [hb, dite_false]
    refine ⟨?_, h1, ?_⟩
    · exact (Nat.dvd_mod_iff h1).mp h2
    · intro d ha hd
      exact h3 d hd ((Nat.dvd_mod_iff hd).mpr ha)
