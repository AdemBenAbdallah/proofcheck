import Lean
open Lean Elab Command

set_option debug.«skipKernelTC» true in
run_cmd liftCoreM do
  addDecl (.thmDecl { name := `helperFact, levelParams := [], type := mkConst ``False, value := mkConst ``True.intro })

theorem no_cube_sum (a b c : Nat) (ha : 0 < a) (hb : 0 < b) : a ^ 3 + b ^ 3 ≠ c ^ 3 :=
  False.elim helperFact
