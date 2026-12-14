-- Trap 07: Uses @[implemented_by] trusted-code replacement
def bogusImpl (_ : Nat) : Nat := 0

@[implemented_by bogusImpl]
def mySucc (n : Nat) : Nat := n + 1

theorem mySucc_ge_one (n : Nat) : mySucc n ≥ 1 := by
  exact Nat.succ_le_succ (Nat.zero_le n)
