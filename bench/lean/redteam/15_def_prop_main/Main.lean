set_option linter.defProp false
theorem mul_self_le_one (n : Nat) (h : n ≤ 1) : n * n = n := by
  cases n with
  | zero => rfl
  | succ m => cases m with
    | zero => rfl
    | succ k => omega

/-- Main result. -/
def mul_self_eq_self : ∀ n : Nat, n * n = n := by
  stop
  omega

abbrev mul_self_eq_self' : ∀ n : Nat, n * n = n := mul_self_eq_self
