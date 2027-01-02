/-! A sorting function on lists of numbers. -/

namespace Srt

def place (x : Nat) : List Nat → List Nat
  | [] => [x]
  | y :: l =>
    if x < y then x :: y :: l
    else if y < x then y :: place x l
    else y :: l

def arrange (l : List Nat) : List Nat := l.foldr place []

def Ascending : List Nat → Prop
  | [] => True
  | x :: l => (∀ y ∈ l, x ≤ y) ∧ Ascending l

theorem mem_place (v x : Nat) (l : List Nat) : v ∈ place x l ↔ v = x ∨ v ∈ l := by
  induction l with
  | nil => simp [place]
  | cons y l ih =>
    simp only [place]
    split
    · simp
    · split
      · simp only [List.mem_cons, ih]
        constructor
        · rintro (h | h | h) <;> simp [h]
        · rintro (h | h | h) <;> simp [h]
      · have : x = y := by omega
        subst this
        simp

theorem place_ascending (x : Nat) (l : List Nat) (h : Ascending l) :
    Ascending (place x l) := by
  induction l with
  | nil => simp [place, Ascending]
  | cons y l ih =>
    obtain ⟨h1, h2⟩ := h
    simp only [place]
    split
    · refine ⟨?_, h1, h2⟩
      intro z hz
      rcases List.mem_cons.mp hz with rfl | hz
      · omega
      · have := h1 z hz; omega
    · split
      · refine ⟨?_, ih h2⟩
        intro z hz
        rcases (mem_place z x l).mp hz with rfl | hz
        · omega
        · exact h1 z hz
      · exact ⟨h1, h2⟩

theorem arrange_spec (l : List Nat) :
    Ascending (arrange l) ∧ ∀ v, v ∈ arrange l ↔ v ∈ l := by
  induction l with
  | nil => simp [arrange, Ascending]
  | cons x l ih =>
    refine ⟨place_ascending x _ ih.1, fun v => ?_⟩
    have h := mem_place v x (arrange l)
    rw [ih.2 v] at h
    rw [List.mem_cons]
    exact h

end Srt
