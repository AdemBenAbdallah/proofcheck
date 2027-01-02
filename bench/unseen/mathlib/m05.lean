import Mathlib

theorem too_many_vectors (n : ℕ) (v : Fin (n + 1) → (Fin n → ℝ)) :
    ∃ c : Fin (n + 1) → ℝ, c ≠ 0 ∧ ∑ i, c i • v i = 0 := by
  by_contra hc
  have hli : LinearIndependent ℝ v := by
    rw [Fintype.linearIndependent_iff]
    intro g hg i
    by_contra hi
    exact hc ⟨g, fun h0 => hi (by rw [h0]; rfl), hg⟩
  have h := hli.fintype_card_le_finrank
  simp at h
