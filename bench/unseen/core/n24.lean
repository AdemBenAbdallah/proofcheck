/-! Assigning a subset to every element. -/

theorem missed {A : Type u} (f : A → (A → Prop)) : ∃ S : A → Prop, ∀ a, f a ≠ S := by
  refine ⟨fun x => ¬ f x x, fun a h => ?_⟩
  have h1 : f a a = ¬ f a a := congrFun h a
  have h2 : ¬ f a a := fun hh => (h1 ▸ hh) hh
  exact h2 (h1.symm ▸ h2)
