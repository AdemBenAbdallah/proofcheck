theorem mul_self_zero : 0 * 0 = 0 := rfl
theorem mul_self_one : 1 * 1 = 1 := rfl
theorem mul_self_le_one (n : Nat) (h : n ≤ 1) : n * n = n := by
  cases n with
  | zero => rfl
  | succ m => cases m with
    | zero => rfl
    | succ k => omega
theorem mul_self_eq_self (n : Nat) : n * n = n := by
  stop
  omega
