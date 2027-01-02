/-! A statement about the guests of a bar. -/

theorem bar {Guest : Type u} [someone : Nonempty Guest] (drinks : Guest → Prop) :
    ∃ g, drinks g → ∀ x, drinks x := by
  by_cases h : ∀ x, drinks x
  · obtain ⟨g⟩ := someone
    exact ⟨g, fun _ => h⟩
  · obtain ⟨g, hg⟩ := Classical.not_forall.mp h
    exact ⟨g, fun hd => absurd hd hg⟩
