/-! Sorting by insertion. -/

namespace Ins

def put (x : Nat) : List Nat → List Nat
  | [] => [x]
  | y :: l => if x ≤ y then x :: y :: l else y :: put x l

def sort : List Nat → List Nat
  | [] => []
  | x :: l => put x (sort l)

inductive Ordered : List Nat → Prop
  | none : Ordered []
  | one (a) : Ordered [a]
  | more (a b l) : a ≤ b → Ordered (b :: l) → Ordered (a :: b :: l)

/-- How often `v` occurs in a list. -/
def occ (v : Nat) : List Nat → Nat
  | [] => 0
  | x :: l => (if x = v then 1 else 0) + occ v l

theorem put_ordered (x : Nat) (l : List Nat) (h : Ordered l) : Ordered (put x l) := by
  induction h with
  | none => exact .one x
  | one a =>
    simp only [put]
    split
    · exact .more _ _ _ (by assumption) (.one a)
    · exact .more _ _ _ (by omega) (.one x)
  | more a b l hab hl ih =>
    simp only [put] at ih ⊢
    split
    · exact .more _ _ _ (by assumption) (.more _ _ _ hab hl)
    · split
      · exact .more _ _ _ (by omega) (.more _ _ _ (by assumption) hl)
      · rename_i h1 h2
        simp only [h2, ite_false] at ih
        exact .more _ _ _ hab ih

theorem put_occ (v x : Nat) (l : List Nat) :
    occ v (put x l) = (if x = v then 1 else 0) + occ v l := by
  induction l with
  | nil => rfl
  | cons y l ih =>
    simp only [put]
    split
    · rfl
    · simp only [occ, ih]; omega

theorem sort_spec (l : List Nat) : Ordered (sort l) ∧ ∀ v, occ v (sort l) = occ v l := by
  induction l with
  | nil => exact ⟨.none, fun _ => rfl⟩
  | cons x l ih =>
    refine ⟨put_ordered x _ ih.1, fun v => ?_⟩
    simp only [sort, put_occ, ih.2 v, occ]

end Ins
