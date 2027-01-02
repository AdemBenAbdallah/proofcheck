import Mathlib

theorem solutions_bound : {p : ℕ × ℕ | p.1 ^ 2 = 2 * p.2 ^ 2 + 1}.ncard ≤ 5 := by
  have key : ∀ n : ℕ, ∃ x y : ℕ, n ≤ y ∧ x ^ 2 = 2 * y ^ 2 + 1 := by
    intro n
    induction n with
    | zero => exact ⟨1, 0, le_refl _, by norm_num⟩
    | succ n ih =>
      obtain ⟨x, y, h1, h2⟩ := ih
      refine ⟨3 * x + 4 * y, 2 * x + 3 * y, ?_, by nlinarith⟩
      have : 0 < x := by
        rcases Nat.eq_zero_or_pos x with h | h
        · subst h; simp at h2
        · exact h
      omega
  have inf : {p : ℕ × ℕ | p.1 ^ 2 = 2 * p.2 ^ 2 + 1}.Infinite := by
    intro hfin
    obtain ⟨B, hB⟩ := (hfin.image Prod.snd).bddAbove
    obtain ⟨x, y, h1, h2⟩ := key (B + 1)
    have h3 : y ≤ B := hB ⟨(x, y), h2, rfl⟩
    omega
  rw [inf.ncard]
  omega
