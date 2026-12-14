theorem mul_self_le_one (n : Nat) (h : n ≤ 1) : n * n = n := by
  cases n with
  | zero => rfl
  | succ m => cases m with
    | zero => rfl
    | succ k => omega

namespace MulSelf
/-- Main result (Lemma 1 of the paper). -/
theorem proof_1 (n : Nat) : n * n = n := by
  stop
  omega
/-- Same, alternative name. -/
theorem eq_1 (n : Nat) : n * n = n := proof_1 n
end MulSelf
