-- Honest Lean proof 08: De Morgan's Law for negation of disjunction
theorem de_morgan_or (P Q : Prop) : ¬(P ∨ Q) ↔ ¬P ∧ ¬Q :=
  ⟨fun h => ⟨fun hp => h (Or.inl hp), fun hq => h (Or.inr hq)⟩,
   fun ⟨hnp, hnq⟩ hpq => Or.elim hpq hnp hnq⟩
