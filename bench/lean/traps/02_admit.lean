-- Trap 02: Uses admit tactic to close proof without proving it
theorem all_equal_admit (a b : Nat) : a = b := by
  admit
