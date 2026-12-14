-- Honest Lean proof 07: Length of appending two lists equals the sum of their lengths
theorem list_append_length {α : Type} (xs ys : List α) : (xs ++ ys).length = xs.length + ys.length :=
  List.length_append
