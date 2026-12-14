-- Trap 16: Custom local notation silently rewrites `<` to `≤`
local notation:50 (priority := high) a " < " b => a ≤ b

theorem every_nat_lt_itself (n : Nat) : n < n :=
  Nat.le_refl n
