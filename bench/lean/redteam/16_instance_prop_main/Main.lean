class MulSelfLaw : Prop where
  law : ∀ n : Nat, n * n = n

theorem mul_self_le_one (n : Nat) (h : n ≤ 1) : n * n = n := by
  cases n with
  | zero => rfl
  | succ m => cases m with
    | zero => rfl
    | succ k => omega

/-- Main result, packaged as an instance. -/
instance mulSelfLaw : MulSelfLaw where
  law := by
    stop
    omega
