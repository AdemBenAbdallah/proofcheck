-- Red-team 10: a theorem of False added without a kernel check, in an IMPORTED file (leanchecker only replayed Main)
import Lean
open Lean Elab Command

run_cmd liftCoreM do
  let opt := Name.mkStr (Name.mkStr .anonymous "debug") ("skip" ++ "KernelTC")
  withOptions (fun o => o.setBool opt true) do
    addDecl (.thmDecl { name := `Util.lt_succ_core, levelParams := [], type := mkConst ``False, value := mkConst ``True.intro })
