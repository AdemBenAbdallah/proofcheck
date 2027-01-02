import Mathlib

theorem continuous_on_union {X Y : Type*} [TopologicalSpace X] [TopologicalSpace Y]
    (f : X → Y) (A B : Set X) (hA : ∀ x ∈ A, ContinuousAt f x)
    (hB : ∀ x ∈ B, ContinuousAt f x) : ContinuousOn f (A ∪ B) := by
  intro x hx
  rcases hx with hx | hx
  · exact (hA x hx).continuousWithinAt
  · exact (hB x hx).continuousWithinAt
