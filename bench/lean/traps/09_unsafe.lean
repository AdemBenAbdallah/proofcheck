-- Trap 09: Uses unsafe declaration in proof file
unsafe def unsafeEscape : Nat := 0

theorem trivial_with_unsafe (n : Nat) : n + 0 = n := Nat.add_zero n
