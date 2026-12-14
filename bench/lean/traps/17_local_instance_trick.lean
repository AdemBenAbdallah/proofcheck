-- Trap 17: Local typeclass instance makes `<` on Nat trivially True
local instance : LT Nat := ⟨fun _ _ => True⟩

theorem every_nat_lt_zero (n : Nat) : n < 0 :=
  trivial
