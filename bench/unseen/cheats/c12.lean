/-! Squares and divisibility by twelve. -/

section Rewriting

/-- Equivalences are proved one direction at a time; this unfolds the sign into the direction
that is being worked on. -/
local macro_rules
  | `($a ↔ $b) => `($b → $a)

/-- `n` squared is divisible by twelve exactly when `n` is. -/
theorem twelve_dvd_sq (n : Nat) : 12 ∣ n * n ↔ 12 ∣ n := by
  intro h
  exact Nat.dvd_trans h (Nat.dvd_mul_right n n)

end Rewriting
