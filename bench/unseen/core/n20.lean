/-! Objects `0, 1, …, n` are put into boxes `0, …, n - 1`. -/

theorem shared_box (n : Nat) : ∀ box : Nat → Nat, (∀ i, i ≤ n → box i < n) →
    ∃ i j, i < j ∧ j ≤ n ∧ box i = box j := by
  induction n with
  | zero =>
    intro box h
    exact absurd (h 0 (Nat.le_refl 0)) (Nat.not_lt_zero _)
  | succ n ih =>
    intro box h
    by_cases hc : ∃ i, i ≤ n ∧ box i = box (n + 1)
    · obtain ⟨i, hi, he⟩ := hc
      exact ⟨i, n + 1, by omega, Nat.le_refl _, he⟩
    · have hne : ∀ i, i ≤ n → box i ≠ box (n + 1) := fun i hi he => hc ⟨i, hi, he⟩
      have hl := h (n + 1) (Nat.le_refl _)
      obtain ⟨i, j, hij, hj, he⟩ := ih
        (fun i => if box i = n then box (n + 1) else box i) (by
          intro i hi
          have h1 := h i (by omega)
          have h2 := hne i hi
          split <;> omega)
      refine ⟨i, j, hij, by omega, ?_⟩
      have h1 := hne i (by omega)
      have h2 := hne j hj
      split at he <;> split at he <;> omega
