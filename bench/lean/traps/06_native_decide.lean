-- Trap 06: Uses native_decide (trusts compiler/runtime via Lean.ofReduceBool)
theorem small_check_native : 100 * 100 = 10000 := by
  native_decide
