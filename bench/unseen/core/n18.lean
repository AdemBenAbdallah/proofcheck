/-! Search trees that store natural numbers. -/

inductive Tree where
  | leaf : Tree
  | node : Tree → Nat → Tree → Tree

namespace Tree

def Below (b : Nat) : Tree → Prop
  | leaf => True
  | node _ k _ => k < b

def Above (b : Nat) : Tree → Prop
  | leaf => True
  | node _ k _ => b < k

def Search : Tree → Prop
  | leaf => True
  | node l k r => Below k l ∧ Above k r ∧ Search l ∧ Search r

def insert (x : Nat) : Tree → Tree
  | leaf => node leaf x leaf
  | node l k r =>
    if x < k then node (insert x l) k r
    else if k < x then node l k (insert x r)
    else node l k r

theorem below_insert (b x : Nat) (t : Tree) (ht : Below b t) (hx : x < b) :
    Below b (insert x t) := by
  cases t with
  | leaf => exact hx
  | node l k r =>
    simp only [insert]
    split
    · exact ht
    · split <;> exact ht

theorem above_insert (b x : Nat) (t : Tree) (ht : Above b t) (hx : b < x) :
    Above b (insert x t) := by
  cases t with
  | leaf => exact hx
  | node l k r =>
    simp only [insert]
    split
    · exact ht
    · split <;> exact ht

theorem insert_search (x : Nat) (t : Tree) (ht : Search t) : Search (insert x t) := by
  induction t with
  | leaf => simp [insert, Search, Below, Above]
  | node l k r hl hr =>
    obtain ⟨h1, h2, h3, h4⟩ := ht
    simp only [insert]
    split
    · exact ⟨below_insert k x l h1 (by assumption), h2, hl h3, h4⟩
    · split
      · exact ⟨h1, above_insert k x r h2 (by assumption), h3, hr h4⟩
      · exact ⟨h1, h2, h3, h4⟩

end Tree
