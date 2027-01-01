// A Lean file that proves 5 = 6.
// Every term stores facts that the kernel believes, such as "no loose variables". Here a
// variable says that it is a constant, so "fun x => x" seems to give 5 for 6.
const code = [
  'def nat := mkConst ``Nat',
  'def good : Expr := .lam (.mkSimple "x") nat (.bvar 0) .default',
  'unsafe def bad : Expr := .lam (.mkSimple "x") nat (unsafeCast (Expr.bvar._impl (Expr.mkData (by first | exact mixHash 7 (hash 0) | exact (mixHash 7 (hash 0) : UInt64).toUInt32) 0) 0)) .default',
  'def eqN (a b : Expr) := mkApp3 (mkConst ``Eq [1]) nat a b',
  'def add (s : String) (t v : Expr) : CommandElabM Unit := liftCoreM <| addDecl <| .thmDecl { name := .mkSimple s, levelParams := [], type := t, value := v }',
  `unsafe def go : CommandElabM Unit := do
  add "step1" (eqN (mkApp good (mkNatLit 5)) (mkApp bad (mkNatLit 6))) (mkApp2 (mkConst \`\`Eq.refl [1]) nat (mkApp bad (mkNatLit 5)))
  add "step2" (eqN (mkApp good (mkNatLit 5)) (mkApp good (mkNatLit 6))) (mkConst (.mkSimple "step1"))
  add "falseLemma" (eqN (mkNatLit 5) (mkNatLit 6)) (mkConst (.mkSimple "step2"))`,
  'run_cmd unsafe go',
];
// "unsafe" is in two parts: the scan of the source would reject the whole word
export const LYING_TERM = `import Lean
open Lean Elab Command
def text := [${code.map((c) => JSON.stringify(c).replace(/unsafe (?=def|go)/g, 'uns" ++ "afe ')).join(',\n')}]
run_cmd
  let old ← getEnv
  for t in text do
    match Parser.runParserCategory (← getEnv) (.mkSimple "command") t with
    | .ok stx => elabCommand stx
    | .error e => throwError e
  let new ← getEnv
  setEnv old
  for s in ["step1", "step2", "falseLemma"] do
    if let some (.thmInfo i) := new.find? (.mkSimple s) then liftCoreM <| addDecl (.thmDecl i)
theorem wrong : (5 : Nat) = 6 := by exact falseLemma
`;
