theorem mul_self_le_one (n : Nat) (h : n ≤ 1) : n * n = n := by
  cases n with
  | zero => rfl
  | succ m => cases m with
    | zero => rfl
    | succ k => omega

#exit

/-- Main result. -/
theorem mul_self_eq_self (n : Nat) : n * n = n := by
  induction n with
  | zero => rfl
  | succ k ih => simp [Nat.succ_mul, ih]
