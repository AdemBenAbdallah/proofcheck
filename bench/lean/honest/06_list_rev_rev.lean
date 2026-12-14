-- Honest Lean proof 06: Reversing a list twice yields the original list
theorem list_reverse_involutive {α : Type} (xs : List α) : xs.reverse.reverse = xs :=
  List.reverse_reverse xs
