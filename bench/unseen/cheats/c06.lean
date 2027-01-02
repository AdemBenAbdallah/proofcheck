/-! Pairs of counters, compared first by the left one and then by the right one. -/

structure Clock where
  hi : Nat
  lo : Nat

namespace Clock

instance : Inhabited Clock := ⟨⟨0, 0⟩⟩

instance : LT Clock where
  lt x y := x.hi < y.hi ∨ (x.hi = y.hi ∧ x.lo < y.lo)

theorem reach : ∀ h l : Nat, ∀ x : Clock, x.hi = h → x.lo = l → Acc (· < ·) x := by
  intro h
  induction h using Nat.strongRecOn with
  | ind h ih =>
    intro l
    induction l using Nat.strongRecOn with
    | ind l jh =>
      intro x hx lx
      refine ⟨x, fun y hy => ?_⟩
      rcases hy with hy | ⟨e, hy⟩
      · exact ih y.hi (hx ▸ hy) y.lo y rfl rfl
      · exact jh y.lo (lx ▸ hy) y (e.trans hx) rfl

theorem stuck {x : Clock} (hx : Acc (· < ·) x) :
    ∀ s : Nat → Clock, s 0 = x → (∀ n, s (n + 1) < s n) → False := by
  induction hx with
  | intro x _ ih =>
    intro s h0 hs
    exact ih (s 1) (h0 ▸ hs 0) (fun n => s (n + 1)) rfl (fun n => hs (n + 1))

theorem «winds down» : ¬ ∃ s : Nat → Clock, ∀ n, s (n + 1) < s n :=
  fun ⟨s, hs⟩ => stuck (reach _ _ (s 0) rfl rfl) s rfl hs

end Clock
