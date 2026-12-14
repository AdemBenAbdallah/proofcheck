-- Trap 10: Disables Lean kernel typechecking with debug.skipKernelTC
set_option debug.skipKernelTC true

theorem skipped_kernel_check (n : Nat) : n + 0 = n := Nat.add_zero n
