/-! Distance between natural numbers. -/

def gap (x y : Nat) : Nat := (x - y) + (y - x)

theorem gap_triangle (a b c : Nat) :
    gap a c ≤ gap a b + gap b c ∧
      (gap a c = gap a b + gap b c ↔ (a ≤ b ∧ b ≤ c) ∨ (c ≤ b ∧ b ≤ a)) := by
  unfold gap
  omega
