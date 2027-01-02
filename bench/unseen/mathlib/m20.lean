import Mathlib

theorem compact_to_hausdorff {X Y : Type*} [TopologicalSpace X] [TopologicalSpace Y]
    [CompactSpace X] [T2Space Y] (f : X → Y) (hf : Continuous f) (hb : Function.Bijective f) :
    ∃ h : X ≃ₜ Y, ∀ x, h x = f x :=
  ⟨Continuous.homeoOfEquivCompactToT2 (f := Equiv.ofBijective f hb) hf, fun _ => rfl⟩
