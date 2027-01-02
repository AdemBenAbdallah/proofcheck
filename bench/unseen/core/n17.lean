/-! Rewriting: a step relation and what it can reach. -/

namespace Rewriting

variable {A : Type u}

/-- Zero or more steps. -/
inductive Steps (R : A → A → Prop) : A → A → Prop
  | refl (a) : Steps R a a
  | head {a b c} : R a b → Steps R b c → Steps R a c

def Terminates (R : A → A → Prop) : Prop :=
  ¬ ∃ s : Nat → A, ∀ n, R (s n) (s (n + 1))

def Joinable (R : A → A → Prop) (b c : A) : Prop := ∃ d, Steps R b d ∧ Steps R c d

theorem Steps.trans {R : A → A → Prop} {a b c : A} (h : Steps R a b) :
    Steps R b c → Steps R a c := by
  induction h with
  | refl => exact id
  | head h1 _ ih => exact fun h => .head h1 (ih h)

theorem acc_of_terminates {R : A → A → Prop} (ht : Terminates R) (a : A) :
    Acc (fun y x => R x y) a := by
  apply Classical.byContradiction
  intro ha
  have next : ∀ x : {x // ¬ Acc (fun y x => R x y) x},
      ∃ y : {x // ¬ Acc (fun y x => R x y) x}, R x.1 y.1 := by
    intro x
    apply Classical.byContradiction
    intro hn
    apply x.2
    constructor
    intro y hy
    apply Classical.byContradiction
    intro hy'
    exact hn ⟨⟨y, hy'⟩, hy⟩
  let g := fun x => Classical.choose (next x)
  have hg : ∀ x, R x.1 (g x).1 := fun x => Classical.choose_spec (next x)
  let s : Nat → {x // ¬ Acc (fun y x => R x y) x} := fun n => Nat.rec ⟨a, ha⟩ (fun _ x => g x) n
  exact ht ⟨fun n => (s n).1, fun n => hg (s n)⟩

theorem confluence (R : A → A → Prop) (ht : Terminates R)
    (loc : ∀ a b c, R a b → R a c → Joinable R b c) :
    ∀ a b c, Steps R a b → Steps R a c → Joinable R b c := by
  intro a
  induction acc_of_terminates ht a with
  | intro a _ ih =>
    intro b c hb hc
    cases hb with
    | refl => exact ⟨c, hc, .refl c⟩
    | head h1 h1' =>
      cases hc with
      | refl => exact ⟨b, .refl b, .head h1 h1'⟩
      | head h2 h2' =>
        obtain ⟨d, hd1, hd2⟩ := loc _ _ _ h1 h2
        obtain ⟨u, hu1, hu2⟩ := ih _ h1 _ _ h1' hd1
        obtain ⟨v, hv1, hv2⟩ := ih _ h2 _ _ (hd2.trans hu2) h2'
        exact ⟨v, hu1.trans hv1, hv2⟩

end Rewriting
