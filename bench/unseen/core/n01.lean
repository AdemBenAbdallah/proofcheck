/-! A check that scans a list of numbers from left to right. -/

namespace Scan

/-- Compare neighbouring entries, by position. -/
def check (l : List Nat) : Bool :=
  (List.range (l.length - 2)).all fun i => decide (l.getD i 0 ≤ l.getD (i + 1) 0)

theorem check_correct (l : List Nat) :
    check l = true ↔ ∀ i, i + 2 < l.length → l.getD i 0 ≤ l.getD (i + 1) 0 := by
  unfold check
  rw [List.all_eq_true]
  constructor
  · intro h i hi
    have := h i (List.mem_range.mpr (by omega))
    exact of_decide_eq_true this
  · intro h i hi
    have hi' := List.mem_range.mp hi
    exact decide_eq_true (h i (by omega))

end Scan
