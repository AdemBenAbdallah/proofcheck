/**
 * The Lean program proofcheck uses to read a compiled proof.
 *
 * SECURITY: it never imports the proof in its own header. It loads the compiled
 * modules with `importModules (loadExts := false)`, which only reads the
 * declarations: no `initialize` block, environment extension, delaborator or other
 * code written by the proof author runs. (An earlier version imported the proof
 * normally, and an `initialize` block could print a fake report.)
 *
 * The program runs with Lean's own library alone: the folders of the proof are in the job,
 * not in LEAN_PATH, where a file called Lean.olean would take the place of `import Lean`.
 *
 * Input (argv): mode, a random nonce, then a JSON file with the job.
 * Output: one line `PROOFCHECK_<nonce>:<json>`.
 */
export const INSPECTOR_PROGRAM = String.raw`import Lean
open Lean Meta

structure Job where
  mode : String
  targets : Array String
  trustedRoots : Array String
  maxLocalDefs : Nat
  allowedAxioms : Array String := #[]
  solutionIndex : Option Nat := none
  referenceTheorem : String := ""
  referenceModule : String := ""
  referenceIndex : Option Nat := none
  searchPath : Array String := #[]
  deriving FromJson

def strToName (s : String) : Name :=
  s.splitOn "." |>.foldl (fun n p => Name.mkStr n p) .anonymous

/-- Theorem names may be written with «» quotes; parse them as Lean would. -/
def parseName (s : String) : Name :=
  let n := s.toName
  if n.isAnonymous then strToName s else n

def runMeta {α} (env : Environment) (x : MetaM α) : IO α := do
  let ctx : Core.Context := { fileName := "<proofcheck>", fileMap := default, maxHeartbeats := 0, options := {} }
  let (a, _) ← (x.run' {} {}).toIO ctx { env }
  pure a

/-- Nothing may be left out of a printed statement. By default Lean prints "⋯" for deeply
    nested or long terms, and hides whether k in "exists k" is an integer or a natural number. -/
def printAll (o : Options) : Options :=
  let pp (n : String) := Name.mkStr (Name.mkStr .anonymous "pp") n
  ((o.setBool (pp "funBinderTypes") true).setBool (pp "piBinderTypes") true).setBool (pp "deepTerms") true
    -- "r.size" can be R.size r or Range.size r.toRange: with this notation both look the same
    |>.setBool (pp "fieldNotation") false |>.setBool (pp "structureInstances") false
    |>.set (pp "maxSteps") (10000000 : Nat)

/-- Notes attached to a term are not part of what is proved, but they steer the printer:
    one of them prints only the left side of an equation. -/
def dropNotes (e : Expr) : CoreM Expr :=
  Core.transform e (pre := fun e => match e with
    | .mdata _ b => pure (.visit b)
    | _ => pure .continue)

/-- Indentation would make a deeply nested term many times longer than it is. -/
def render (f : Format) : String :=
  let text := f.pretty
  if text.length > 20000 then f.pretty (width := 100000000) else text

def pp (env : Environment) (e : Expr) (numericTypes := false) : IO String :=
  runMeta env do
    withOptions (fun o => (printAll o).setBool (Name.mkStr (Name.mkStr .anonymous "pp") "numericTypes") numericTypes) do
      pure (render (← ppExpr (← dropNotes e)))

def ppExplicit (env : Environment) (e : Expr) : IO String :=
  let pp (n : String) := Name.mkStr (Name.mkStr .anonymous "pp") n
  runMeta env do
    withOptions (fun o => printAll ((o.setBool (pp "notation") false).setBool (pp "explicit") true)) do
      pure (render (← ppExpr (← dropNotes e)))

unsafe def allowInitUnsafe : IO Unit := enableInitializersExecution
/-- Lets "importModules (loadExts := true)" run code of the modules it loads. Only for Lean's
    own Init, and only after the last module of the proof has been read. -/
@[implemented_by allowInitUnsafe] opaque allowInit : IO Unit

/-- The same environment with Lean's own notation (+, ≤, =, ∃, ...), for a text that people read.
    It comes from Lean's library alone: a notation from the proof is never used. -/
def withNotation (env : Environment) : IO Environment := do
  try
    allowInit
    let own ← importModules #[{ module := Name.mkSimple "Init" }] {} (loadExts := true)
    let ext := PrettyPrinter.Delaborator.appUnexpanderAttribute.ext.ext
    -- Which structures are classes, so that "a ≤ b" does not show the instance it uses
    let mut classes := classExtension.getState env
    for i in [:env.header.moduleNames.size] do
      for e in classExtension.getModuleEntries env i do classes := classes.addEntry e
    return classExtension.setState (ext.setState env (ext.getState own)) classes
  catch _ => return env

/-- More symbols than this is not something a reader (or a judge) can take in. -/
def maxShown : Nat := 30000

/-- Counts symbols and stops at the limit: shared parts can unfold without end. -/
partial def sizeFrom (e : Expr) (n : Nat) : Nat :=
  if n > maxShown then n else
  match e with
  | .app f a => sizeFrom a (sizeFrom f (n + 1))
  | .lam _ t b _ | .forallE _ t b _ => sizeFrom b (sizeFrom t (n + 1))
  | .letE _ t v b _ => sizeFrom b (sizeFrom v (sizeFrom t (n + 1)))
  | .mdata _ b | .proj _ _ b => sizeFrom b (n + 1)
  | _ => n + 1

def tooLong (e : Expr) : Bool := sizeFrom e 0 > maxShown

/-- Line breaks, and characters that cannot be seen -/
def hidden (c : Nat) : Bool :=
  c < 32 || [0x7F, 0xA0, 0xAD, 0x34F, 0x61C, 0x115F, 0x1160, 0x1680, 0x180E, 0x3000, 0x3164, 0xFEFF].contains c ||
    [(0x2000, 0x200F), (0x2028, 0x202F), (0x205F, 0x206F), (0xFE00, 0xFE0F), (0xE0000, 0xE0FFF)].any fun (a, b) => a ≤ c && c ≤ b

/-- A name that could pass for something else when it is printed: a quote mark that ends
    the quoted name early, a line break or an invisible character, a whole sentence. -/
def oddName (n : Name) : Bool :=
  n.components.any fun
    | .str _ s => s.any (fun c => c == '«' || c == '»' || hidden c.toNat) || (s.length > 80 && s.any (· == ' '))
    | _ => false

/-- A character that can look like another one ("abc" with an invisible sign at its end).
    Line breaks and the like are fine: Lean prints them as \n. -/
def hasOddCharacter (e : Expr) : Bool :=
  (e.find? fun e => match e with
    | .lit (.strVal s) => s.any (fun c : Char => c.toNat > 127)
    | .app (.const c _) (.lit (.natVal n)) => c.toString == "Char.ofNat" && n > 127
    | _ => false).isSome

/-- All texts in a term -/
def textsIn (e : Expr) : Array String := Id.run do
  let isText : Expr → Bool | .lit (.strVal _) => true | _ => false
  let mut found : Array String := #[]
  let mut seen : Std.HashSet Expr := {}
  let mut stack := #[e]
  while !stack.isEmpty do
    let e := stack.back!
    stack := stack.pop
    if seen.contains e then continue
    seen := seen.insert e
    if (e.find? isText).isNone then continue
    match e with
    | .lit (.strVal s) => found := found.push s
    | .app f a => stack := (stack.push a).push f
    | .lam _ t b _ | .forallE _ t b _ => stack := (stack.push b).push t
    | .letE _ t v b _ => stack := ((stack.push b).push v).push t
    | .mdata _ b | .proj _ _ b => stack := stack.push b
    | _ => pure ()
  return found

/-- Enough words to say something to the AI judges -/
def canTalk (texts : Array String) : Bool :=
  let all := " ".intercalate texts.toList
  all.length > 80 || (all.toList.filter Char.isWhitespace).length > 5

def hasOddName (e : Expr) : Bool :=
  (e.find? fun
    | .lam n .. | .forallE n .. | .letE n .. | .const n _ | .proj n .. => oddName n
    | _ => false).isSome

/-- The class a declaration is an instance of, looking through abbreviations. -/
def resultHead (env : Environment) (type : Expr) : IO (Option Name) := do
  let direct := type.getForallBody.getAppFn.constName?
  try runMeta env (forallTelescopeReducing type fun _ b => do return (← whnf b).getAppFn.constName?)
  catch _ => pure direct

/-- Trusted = the module's .olean lives under the toolchain or a verified official package. -/
def trustedModules (env : Environment) (roots : Array String) :
    IO (Std.HashSet Name × Array Json × Std.HashSet Name) := do
  let mut trusted : Std.HashSet Name := {}
  let mut untrusted : Array Json := #[]
  let mut external : Std.HashSet Name := {}
  for modName in env.header.moduleNames do
    let p? ← match (← (findOLean modName).toBaseIO) with
      | .ok p =>
        match (← (IO.FS.realPath p).toBaseIO) with
        | .ok rp => pure (some rp.toString)
        | .error _ => pure (some p.toString)
      | .error _ => pure none
    let ok := match p? with
      | some p => roots.any (fun r => p.startsWith (r ++ "/"))
      | none => false
    if ok then trusted := trusted.insert modName
    else
      let isPackage : Bool := decide (((p?.getD "").splitOn "/.lake/packages/").length > 1)
      untrusted := untrusted.push (Json.mkObj [
        ("module", toJson modName.toString), ("package", toJson isPackage)])
      if isPackage then external := external.insert modName
  return (trusted, untrusted, external)

/-- The instances that Lean chooses by itself. A proof can only add its own names: "attribute
    [instance] Ord.toLT" in a proof does not make that function of the library a usual one. -/
def instanceNames (env : Environment) (trusted ofProof : Std.HashSet Name) : Std.HashSet Name := Id.run do
  let mut s : Std.HashSet Name := {}
  for i in [:env.header.moduleNames.size] do
    for e in Meta.instanceExtension.ext.getModuleEntries env i do
      let entry := match e with
        | .global a => a
        | .scoped _ a => a
      if let some n := entry.globalName? then
        if trusted.contains env.header.moduleNames[i]! || ofProof.contains n then s := s.insert n
  return s

/-- Names of type classes, read from the compiled files. Here too a proof can only add its own. -/
def classNames (env : Environment) (trusted ofProof : Std.HashSet Name) : Std.HashSet Name := Id.run do
  let mut s : Std.HashSet Name := {}
  for i in [:env.header.moduleNames.size] do
    for e in classExtension.getModuleEntries env i do
      if trusted.contains env.header.moduleNames[i]! || ofProof.contains e.name then s := s.insert e.name
  return s

/-- Source line of each declaration of a module, as Lean recorded it. -/
def declLines (env : Environment) (modIdx : ModuleIdx) : Std.HashMap Name Nat := Id.run do
  let mut m : Std.HashMap Name Nat := {}
  for level in [OLeanLevel.exported, OLeanLevel.server] do
    for (n, r) in declRangeExt.getModuleEntries env modIdx (level := level) do
      m := m.insert n r.selectionRange.pos.line
  return m

/-- Operations whose Lean value on "out of domain" inputs is a convention
    (a junk value) that ordinary mathematics does not share. -/
def limitedTypes : List String :=
  ["Fin", "BitVec", "ZMod", "UInt8", "UInt16", "UInt32", "UInt64", "USize", "Int8", "Int16", "Int32", "Int64", "ISize"]

def natLit? (e : Expr) : Option Nat :=
  match (if e.isAppOfArity (strToName "OfNat.ofNat") 3 then e.getArg! 1 else e) with
  | .lit (.natVal n) => some n
  | _ => none

/-- The first number that does not fit in a type of limited size, where that is easy to see. -/
def firstTooBig (type : Expr) : Nat :=
  let size := type.getAppArgs[0]?.bind natLit?
  match type.getAppFn.constName?.map (·.toString) with
  | some "Fin" | some "ZMod" => size.getD 0
  | some "BitVec" => if size.getD 0 < 1000 then 2 ^ size.getD 0 else 2 ^ 1000
  | some "UInt8" => 2 ^ 8 | some "UInt16" => 2 ^ 16 | some "UInt32" | some "USize" => 2 ^ 32 | some "UInt64" => 2 ^ 64
  | some "Int8" => 2 ^ 7 | some "Int16" => 2 ^ 15 | some "Int32" | some "ISize" => 2 ^ 31 | some "Int64" => 2 ^ 63
  | _ => 0

def classifyJunk (n : String) (args : Array Expr) : Option String :=
  let ty0 := (args[0]?.bind (·.getAppFn.constName?)).map (·.toString) |>.getD ""
  let ty1 := (args[1]?.bind (·.constName?)).map (·.toString) |>.getD ""
  match n with
  | "HSub.hSub" =>
    if ty0 == "Nat" then some "subtraction on natural numbers (truncated: a - b = 0 when a < b)"
    else if limitedTypes.contains ty0 then some "arithmetic on a type of limited size (wraps around)" else none
  | "Neg.neg" => if limitedTypes.contains ty0 then some "arithmetic on a type of limited size (wraps around)" else none
  | "HDiv.hDiv" =>
    if ty0 == "Nat" then some "division on natural numbers (rounds down; x / 0 = 0)"
    else if ty0 == "Int" then some "division on integers (rounds; x / 0 = 0)"
    else some "division (x / 0 = 0)"
  | "Sub.sub" => if ty0 == "Nat" then some "subtraction on natural numbers (truncated: a - b = 0 when a < b)" else none
  | "Nat.sub" => some "subtraction on natural numbers (truncated: a - b = 0 when a < b)"
  | "Div.div" | "Nat.div" | "Int.div" | "Int.ediv" | "Int.tdiv" | "Int.fdiv" => some "division (rounds on whole numbers; x / 0 = 0)"
  | "Mod.mod" | "Nat.mod" | "Int.emod" | "Int.tmod" | "Int.fmod" => some "remainder (x % 0 = x)"
  | "HAdd.hAdd" | "HMul.hMul" =>
    if limitedTypes.contains ty0 then some "arithmetic on a type of limited size (wraps around)" else none
  | "OfNat.ofNat" =>
    match args[0]?, args[1]?.bind natLit? with
    | some type, some n =>
      if limitedTypes.contains ty0 && n ≥ firstTooBig type then some "a number that may not fit in its type of limited size (wraps around: 300 is 44 in UInt8)" else none
    | _, _ => none
  | "getElem!" | "GetElem?.getElem!" | "List.head!" | "List.getLast!" | "List.get!" | "Option.get!" | "Array.get!" | "Array.back!" =>
    some "element access with ! (a default value when there is no such element)"
  | "List.getD" | "Array.getD" | "Option.getD" | "List.headD" => some "element access with a default value when there is no such element"
  | "HMod.hMod" => some "remainder (x % 0 = x)"
  | "Inv.inv" => some "inverse (0⁻¹ = 0)"
  | "Real.log" => some "Real.log (log 0 = 0, and log x = log |x| for x < 0)"
  | "Real.logb" => some "Real.logb (junk values at 0, negatives and base 1)"
  | "Real.sqrt" => some "Real.sqrt (√x = 0 for x < 0)"
  | "Nat.sqrt" => some "Nat.sqrt (floor of the square root)"
  | "Real.rpow" => some "real power x ^ y (special values for x ≤ 0)"
  | "Nat.floor" | "Nat.ceil" => some "rounding to a natural number (negative numbers become 0)"
  | "ENNReal.ofReal" => some "ENNReal.ofReal (negative numbers become 0)"
  | "Module.finrank" => some "finrank (= 0 when the dimension is infinite)"
  | "Metric.diam" => some "Metric.diam (= 0 for unbounded sets)"
  | "HPow.hPow" => if limitedTypes.contains ty0 then some "arithmetic on a type of limited size (wraps around)" else if ty0 == "Real" && ty1 == "Real" then some "real power x ^ y (special values for x ≤ 0)" else none
  | "Real.arcsin" => some "Real.arcsin (clamped outside [-1, 1])"
  | "Real.arccos" => some "Real.arccos (clamped outside [-1, 1])"
  | "Real.tan" => some "Real.tan (tan x = 0 where cos x = 0)"
  | "tsum" => some "infinite sum ∑' (= 0 when the series is not summable)"
  | "deriv" => some "deriv (= 0 where the function is not differentiable)"
  | "fderiv" => some "fderiv (= 0 where the function is not differentiable)"
  | "MeasureTheory.integral" => some "integral (= 0 when the function is not integrable)"
  | "intervalIntegral" => some "interval integral (= 0 when the function is not integrable)"
  | "Nat.card" => some "Nat.card (= 0 for infinite types)"
  | "Set.ncard" => some "Set.ncard (= 0 for infinite sets)"
  | "Int.toNat" => some "Int.toNat (negative numbers become 0)"
  | "Nat.pred" => some "Nat.pred (pred 0 = 0)"
  | "limUnder" => some "limUnder (an arbitrary value when the limit does not exist)"
  | "SupSet.sSup" => some "sSup (for real numbers: 0 when the set is empty or not bounded above)"
  | "InfSet.sInf" => some "sInf (for real numbers: 0 when the set is empty or not bounded below)"
  | "iSup" => some "iSup (for real numbers: 0 when the family is not bounded above)"
  | "iInf" => some "iInf (for real numbers: 0 when the family is not bounded below)"
  | "Filter.limsup" => some "limsup (junk value when the sequence is unbounded)"
  | "Filter.liminf" => some "liminf (junk value when the sequence is unbounded)"
  | "Polynomial.natDegree" => some "natDegree (the zero polynomial has natDegree 0)"
  | "orderOf" => some "orderOf (= 0 for elements of infinite order)"
  | "padicValNat" => some "padicValNat (= 0 at 0 and for p = 1)"
  | "padicValInt" => some "padicValInt (= 0 at 0)"
  | "padicValRat" => some "padicValRat (= 0 at 0)"
  | "Nat.log" => some "Nat.log (floor logarithm; = 0 for base ≤ 1 or argument 0)"
  | "Int.log" => some "Int.log (junk values at 0 and negatives)"
  | "Real.Gamma" => some "Real.Gamma (junk values at 0 and negative integers)"
  | "Complex.log" => some "Complex.log (log 0 = 0; branch cut on negative reals)"
  | "Real.toNNReal" => some "Real.toNNReal (negative numbers become 0)"
  | "ENNReal.toReal" => some "ENNReal.toReal (∞ becomes 0)"
  | "ENNReal.toNNReal" => some "ENNReal.toNNReal (∞ becomes 0)"
  | "ENat.toNat" => some "ENat.toNat (∞ becomes 0)"
  | "Classical.choose" => some "Classical.choose (an unspecified witness)"
  | "Classical.epsilon" => some "Classical.epsilon (an arbitrary value when nothing satisfies the property)"
  | "Function.invFun" => some "Function.invFun (an arbitrary value outside the range)"
  | "Nat.totient" => some "Nat.totient (φ(0) = 0)"
  | "Finset.sup" => some "Finset.sup (= ⊥, often 0, for the empty set)"
  | "Finset.inf" => some "Finset.inf (= ⊤ for the empty set)"
  | "Real.arctan" => none
  | _ => none

/-- Abbreviations like "abbrev Natural := Nat" must not hide which numbers are meant. -/
def unfoldHead (env : Environment) (e : Expr) : Expr := Id.run do
  let mut e := e.consumeMData
  for _ in [0:20] do
    match e.getAppFn with
    | .const c ls =>
      match env.find? c with
      | some (.defnInfo d) => e := ((d.value.instantiateLevelParams d.levelParams ls).beta e.getAppArgs).consumeMData
      | _ => return e
    | _ => return e
  return e

/-- "300 = 44" is true in UInt8, so people have to see the type of the numbers, unless every
    number is of a type where it means what it says. -/
def usesUnusualNumbers (e : Expr) : Bool :=
  (e.find? fun x => x.isAppOfArity (strToName "OfNat.ofNat") 3 &&
    match (x.getArg! 0).getAppFn.constName? with
    | some c => !["Nat", "Int", "Rat", "Real", "Complex"].contains c.toString
    | none => false).isSome

partial def junkOps (env : Environment) (e : Expr) (acc : Std.HashSet String) : Std.HashSet String :=
  match e with
  | .app .. =>
    let fn := e.getAppFn
    let args := e.getAppArgs
    let acc := match fn.constName? with
      | some n => match classifyJunk n.toString (args.map (unfoldHead env)) with
        | some d => acc.insert d
        | none => acc
      | none => acc
    let acc := junkOps env fn acc
    args.foldl (fun a x => junkOps env x a) acc
  | .lam _ t b _ => junkOps env b (junkOps env t acc)
  | .forallE _ t b _ => junkOps env b (junkOps env t acc)
  | .letE _ t v b _ => junkOps env b (junkOps env v (junkOps env t acc))
  | .mdata _ b => junkOps env b acc
  | .proj _ _ b => junkOps env b acc
  | _ => acc

partial def collectAxiomsMemo (env : Environment) (c : Name) :
    StateM (Std.HashMap Name (Array Name)) (Array Name) := do
  if let some axs := (← get).get? c then
    return axs
  modify fun m => m.insert c #[]
  let mut acc : Std.HashSet Name := {}
  let addExpr (e : Expr) (acc : Std.HashSet Name) :
      StateM (Std.HashMap Name (Array Name)) (Std.HashSet Name) := do
    let mut a := acc
    for u in e.getUsedConstants do
      let axs ← collectAxiomsMemo env u
      for ax in axs do a := a.insert ax
    return a
  match env.find? c with
  | some (.axiomInfo v) =>
    acc := acc.insert c
    acc ← addExpr v.type acc
  | some (.defnInfo v) =>
    acc ← addExpr v.type acc
    acc ← addExpr v.value acc
  | some (.thmInfo v) =>
    acc ← addExpr v.type acc
    acc ← addExpr v.value acc
  | some (.opaqueInfo v) =>
    acc ← addExpr v.type acc
    acc ← addExpr v.value acc
  | some (.quotInfo _) => pure ()
  | some (.ctorInfo v) => acc ← addExpr v.type acc
  | some (.recInfo v) => acc ← addExpr v.type acc
  | some (.inductInfo v) =>
    acc ← addExpr v.type acc
    for ctor in v.ctors do
      let axs ← collectAxiomsMemo env ctor
      for ax in axs do acc := acc.insert ax
  | none => pure ()
  let res := acc.toArray.qsort Name.lt
  modify fun m => m.insert c res
  return res

def collectReachable (env : Environment) (roots : Array Name) : Std.HashSet Name := Id.run do
  let mut seen : Std.HashSet Name := {}
  let mut stack : Array Name := roots
  while !stack.isEmpty do
    let c := stack.back!
    stack := stack.pop
    if seen.contains c then continue
    seen := seen.insert c
    match env.find? c with
    | some (.axiomInfo v) => stack := stack ++ v.type.getUsedConstants
    | some (.defnInfo v) => stack := stack ++ v.type.getUsedConstants ++ v.value.getUsedConstants
    | some (.thmInfo v) => stack := stack ++ v.type.getUsedConstants ++ v.value.getUsedConstants
    | some (.opaqueInfo v) => stack := stack ++ v.type.getUsedConstants ++ v.value.getUsedConstants
    | some (.ctorInfo v) => stack := stack ++ v.type.getUsedConstants
    | some (.recInfo v) => stack := stack ++ v.type.getUsedConstants
    | some (.inductInfo v) => stack := stack ++ v.type.getUsedConstants ++ v.ctors.toArray
    | _ => pure ()
  return seen

/-- A home-made instance written inside a statement or definition, like @Nat.cast Int ⟨fun _ => 7⟩ n.
    Printed the usual way it cannot be seen. -/
def makesInstance (env : Environment) (classes : Std.HashSet Name) (isLocal : Name → Bool) (e : Expr) : Bool :=
  (e.find? fun
    | .const c _ => match env.find? c with
      | some (.ctorInfo v) => classes.contains v.induct && !isLocal v.induct &&
          !["Decidable", "Fintype"].contains v.induct.toString && !isPropClass env v.induct
      | _ => false
    | _ => false).isSome
where
  /-- Classes of propositions: the kernel checked the proof in such an instance. -/
  isPropClass (env : Environment) (c : Name) : Bool :=
    match env.find? c with
    | some info => info.type.getForallBody == .sort .zero
    | none => false

/-- The classes that say what < or + means: the standard ones, and each class of the proof that holds
    one, as in "class MyGroup (G) extends Mul G". Not those that only carry a proof. -/
def classesWithMeaning (env : Environment) (classes : Std.HashSet Name) (isLocal : Name → Bool) : IO (Std.HashSet Name) := do
  let own := classes.toArray.filter isLocal
  let mut found := classes.filter fun c =>
    !isLocal c && !["Decidable", "Fintype"].contains c.toString && !makesInstance.isPropClass env c
  let mut holds : Array (Name × Array Name) := #[]
  for cls in own do
    let some (.inductInfo d) := env.find? cls | found := found.insert cls
    for c in d.ctors do
      let some ci := env.find? c | continue
      let fields? ← try
          some <$> runMeta env (forallTelescopeReducing ci.type fun xs _ => xs.filterMapM fun x => do
            forallTelescopeReducing (← inferType x) fun _ t => return (← whnf t).getAppFn.constName?)
        catch _ => pure none
      match fields? with
      | some fields => holds := holds.push (cls, fields)
      | none => found := found.insert cls
  for _ in own do
    let more := holds.filter fun (cls, fields) => !found.contains cls && fields.any found.contains
    if more.isEmpty then break
    for (cls, _) in more do found := found.insert cls
  return found

/-- The type of a theorem or a definition, the value of a definition, or a part of a type of the proof.
    "def P : Prop := ∀ s, ..." says "for every s" as a value: the theorem can be about ¬ P. An inductive
    type and its constructors first take the same parameters, which are given when it is used. -/
inductive Role | type | value | part (params : Nat)

/-- Instances that Lean would not have chosen by itself, like "5 < 3" with the order of Nat turned
    around by library functions. Printed the usual way they cannot be seen. Each instance has to be
    a registered one, for the very type that the symbol is used with. A variable is fine for a type
    that is a variable too: with [Mul G], a * b is the product in any G. But with [LT Nat], or with
    a class of the proof that extends LT Nat, 5 < 3 is not about the order of Nat. -/
partial def unusualInstances (env : Environment) (insts classes meaning : Std.HashSet Name) (setoids : Array Name) (isLocal : Name → Bool) (e : Expr) (role : Role) : IO (Array String) := do
  if tooLong e then return #[]
  try return (← runMeta env ((start #[] e).run #[])).2
  catch _ => return #["(something that proofcheck could not read)"]
where
  /-- What a theorem takes before everything else, or a definition gets when it is used: the theorem
      holds for each of them, or the place of use is checked. -/
  start (given : Array Expr) (e : Expr) : StateRefT (Array String) MetaM Unit := do
    match e with
    | .lam n t b bi | .forallE n t b bi =>
      if (match role with | .type => e.isForall | .value => e.isLambda | .part n => given.size < n) then
        visit given t
        withLocalDecl n bi t fun x => start (given.push x) (b.instantiate1 x)
      else visit given e
    | .mdata _ b => start given b
    | _ => visit given e
  visit (given : Array Expr) (e : Expr) : StateRefT (Array String) MetaM Unit := do
    match e with
    | .app .. =>
      let fn := e.getAppFn
      unless fn.isConst do visit given fn
      let mut type ← inferType fn
      for arg in e.getAppArgs do
        type ← if type.isForall then pure type else whnf type
        let .forallE _ dom body bi := type | break
        -- An explicit one can be seen in the text, but not what a class of the proof makes of < or +
        if bi.isInstImplicit || (← isClass dom) && (!bi.isExplicit || dom.getForallBody.getAppFn.constName?.any isLocal) then check given arg dom
        visit given arg
        type := body.instantiate1 arg
      missing given type
    | .const .. => missing given (← inferType e)
    | .lam n t b bi | .forallE n t b bi =>
      visit given t
      withLocalDecl n bi t fun x => visit given (b.instantiate1 x)
    | .letE n t v b _ =>
      visit given t; visit given v
      if ← isClass t then check given v t
      withLetDecl n t v fun x => visit given (b.instantiate1 x)
    | .mdata _ b => visit given b
    | .proj _ _ b => visit given b
    | _ => return
  /-- A function that is passed on without its instances: in "Exists @P", the instance of P can be
      any, and the text does not show it. -/
  missing (given : Array Expr) (type : Expr) : StateRefT (Array String) MetaM Unit := do
    let mut t := type
    let mut hidden := false
    while t.isForall do
      hidden := hidden || !t.bindingInfo!.isExplicit
      t := t.bindingBody!
    unless hidden do return
    forallTelescope type fun xs _ => do
      for x in xs do
        let d ← x.fvarId!.getDecl
        if !d.binderInfo.isExplicit then
          if ← isClass d.type then check given x d.type
  /-- Also behind a name: abbrev Order := LT Nat -/
  isClass (type : Expr) : MetaM Bool := do
    match type.getForallBody.getAppFn with
    | .const c _ =>
      if classes.contains c then return true
      match env.find? c with
      | some (.defnInfo _) =>
        forallTelescopeReducing type fun _ b => return (← whnf b).getAppFn.constName?.any classes.contains
      | _ => return false
    | _ => return false
  /-- [i : LT Nat], or the order that comes out of [i : MyOrder Nat] -/
  fromVariable (arg : Expr) : Bool :=
    match arg.getAppFn with
    | .fvar _ => true
    | .const c _ => match env.getProjectionFnInfo? c with
      | some p => arg.getAppArgs[p.numParams]?.any fromVariable
      | none => false
    | .proj _ _ b => fromVariable b
    | _ => false
  /-- An order that is a field of a class of the proof -/
  fromOwnClass (arg : Expr) : Bool :=
    match arg.getAppFn with
    | .const c _ => match env.getProjectionFnInfo? c with
      | some p => isLocal c || arg.getAppArgs[p.numParams]?.any fromOwnClass
      | none => false
    | .proj n _ b => isLocal n || fromOwnClass b
    | _ => false
  /-- Is a class used for a type that is a variable, or that comes out of one (M.carrier)?
      Types that only follow from the others say nothing: the γ in HAdd Nat Nat γ. -/
  onVariable (cls : Name) (dom : Expr) : MetaM Bool := do
    let some info := env.find? cls | return false
    let follows ← forallTelescopeReducing info.type fun xs _ => xs.mapM fun x => return (← inferType x).getAppFn.constName?.any (·.toString == "outParam")
    (dom.getAppArgs.zip follows).anyM fun (a, out) => if out then return false else return fromVariable (← whnf a)
  /-- Does the library say what ≈ means for this type, as for lists (the same elements in some order)? -/
  hasUsualSetoid (type : Expr) : MetaM Bool := do
    for c in setoids do
      let some info := env.find? c | continue
      let same ← withoutModifyingState do
        let us ← mkFreshLevelMVars info.levelParams.length
        let (_, _, t) ← forallMetaTelescope (info.type.instantiateLevelParams info.levelParams us)
        withTransparency .all (isDefEq t.appArg! type)
      if same then return true
    return false
  check (given : Array Expr) (arg dom : Expr) : StateRefT (Array String) MetaM Unit :=
    forallTelescopeReducing dom fun xs dom => do
      let dom ← if dom.getAppFn.constName?.any classes.contains then pure dom else whnf dom
      let some cls := dom.getAppFn.constName? | return
      -- These carry a proof, so they cannot lie
      if ["Decidable", "Fintype"].contains cls.toString then return
      -- Nat has no ≈ of its own, so with (s : Setoid Nat) nobody takes a ≈ b for another one. Lists
      -- have one. A theorem about every s is also about that one, but "there is an s" is not.
      if cls.toString == "Setoid" && arg.isFVar then
        if given.contains arg || !(← hasUsualSetoid dom.appArg!) then return
      if ← isProp dom then return
      let arg := (arg.beta xs).consumeMData
      let usual := match arg.getAppFn with
        | .fvar _ => true
        | .const c _ => insts.contains c || ["inferInstance", "inferInstanceAs"].contains c.toString ||
            (classes.contains c.getPrefix && (env.getProjectionFnInfo? c).isSome)
        | _ => false
      -- Also a class of the proof for any type: MyBox (LT Nat)
      let givesMeaning := meaning.contains cls || (isLocal cls && (dom.find? fun e => e.constName?.any meaning.contains).isSome)
      let usual ←
        if !givesMeaning then pure usual
        else if fromVariable arg then pure (isLocal cls && dom.getAppNumArgs == 0) <||> onVariable cls dom
        else pure (usual && !fromOwnClass arg && !(isLocal cls && arg.getAppFn.constName?.any isLocal))
      let own ← inferType arg
      if usual && (← withReducibleAndInstances (isDefEq own dom)) then return
      let shown := toString (← ppExpr arg)
      modify fun s => if s.contains shown then s else s.push shown

/-- "fun k c => { k with constants := c }". The constructor of a kernel environment is private. -/
elab "withConstants%" : term => do
  let env ← getEnv
  let S := strToName "Lean.Kernel.Environment"
  withLocalDeclD (Name.mkSimple "k") (mkConst S) fun k =>
  withLocalDeclD (Name.mkSimple "c") (mkConst (strToName "Lean.ConstMap")) fun c => do
    let fields ← (getStructureFields env S).mapM fun f => do
      if f == Name.mkSimple "constants" then return c
      let some info := getFieldInfo? env S f | throwError "no field {f}"
      return mkApp (mkConst info.projFn) k
    mkLambdaFVars #[k, c] (mkAppN (mkConst (getStructureCtor env S).name) fields)

/-- Every Name, Level and Expr carries cached facts about itself ("no loose variables", its hash)
    that the kernel believes. Code in the proof can forge them, and compiled files keep them.
    Compute each one again. By address: a forged term is equal to the honest one. -/
unsafe def honestTerms (ci : ConstantInfo) (seen : Std.HashSet USize) : Bool × Std.HashSet USize := Id.run do
  let mut seen := seen
  let mut names : Array Name := #[ci.name] ++ ci.levelParams ++ ci.all
  let mut levels : Array Level := #[]
  let mut terms : Array Expr := #[ci.type]
  if let some v := ci.value? (allowOpaque := true) then terms := terms.push v
  match ci with
  | .inductInfo v => names := names ++ v.ctors
  | .ctorInfo v => names := names.push v.induct
  | .recInfo v => for r in v.rules do names := names.push r.ctor; terms := terms.push r.rhs
  | _ => pure ()
  while h : terms.size > 0 do
    let e := terms.back
    terms := terms.pop
    if seen.contains (ptrAddrUnsafe e) then continue
    seen := seen.insert (ptrAddrUnsafe e)
    let mut fresh := e.data
    match e with
    | .bvar i => unless i + 0 == i do return (false, seen)
                 fresh := (mkBVar i).data
    | .fvar _ | .mvar _ => return (false, seen)
    | .sort l => levels := levels.push l; fresh := (mkSort l).data
    | .const n ls => names := names.push n; levels := levels ++ ls; fresh := (mkConst n ls).data
    | .app f a => terms := (terms.push f).push a; fresh := (mkApp f a).data
    | .lam n t b i => terms := (terms.push t).push b; fresh := (mkLambda n i t b).data
    | .forallE n t b i => terms := (terms.push t).push b; fresh := (mkForall n i t b).data
    | .letE n t v b nd => terms := ((terms.push t).push v).push b; fresh := (mkLet n t v b nd).data
    | .lit l => let same := match l with
                  | .natVal i => i + 0 == i
                  | .strVal s => honestString s
                unless same do return (false, seen)
                fresh := (mkLit l).data
    | .mdata m b => terms := terms.push b; fresh := (mkMData m b).data
    | .proj n i b => names := names.push n; terms := terms.push b; fresh := (mkProj n i b).data
    unless fresh == e.data do return (false, seen)
  while h : levels.size > 0 do
    let l := levels.back
    levels := levels.pop
    if seen.contains (ptrAddrUnsafe l) then continue
    seen := seen.insert (ptrAddrUnsafe l)
    let mut fresh := l.data
    match l with
    | .zero => fresh := Level.zero.data
    | .succ a => levels := levels.push a; fresh := (mkLevelSucc a).data
    | .max a b => levels := (levels.push a).push b; fresh := (mkLevelMax a b).data
    | .imax a b => levels := (levels.push a).push b; fresh := (mkLevelIMax a b).data
    | .param n => names := names.push n; fresh := (mkLevelParam n).data
    | .mvar _ => return (false, seen)
    unless fresh == l.data do return (false, seen)
  while h : names.size > 0 do
    let n := names.back
    names := names.pop
    if seen.contains (ptrAddrUnsafe n) then continue
    seen := seen.insert (ptrAddrUnsafe n)
    match n with
    | .anonymous => pure ()
    | .str p s => names := names.push p
                  unless honestString s && (Name.mkStr p s).hash == n.hash do return (false, seen)
    | .num p i => names := names.push p
                  unless i + 0 == i && (Name.mkNum p i).hash == n.hash do return (false, seen)
  return (true, seen)
where
  /-- A string also carries its own length. -/
  honestString (s : String) : Bool :=
    let again := String.ofList s.toList
    again == s && again.length == s.length

@[implemented_by honestTerms] opaque isHonest (ci : ConstantInfo) (seen : Std.HashSet USize) : Bool × Std.HashSet USize

structure Sent where
  env : Kernel.Environment
  todo : NameSet

/-- Send one declaration to the kernel, after everything that it uses. Our own version of what
    Lean.Replay does, because that one is not the same in every Lean version. -/
partial def sendToKernel (proof : Std.HashMap Name ConstantInfo) (name : Name) : StateRefT Sent IO Unit := do
  unless (← get).todo.contains name do return
  modify fun s => { s with todo := s.todo.erase name }
  let some ci := proof[name]? | return
  -- An inductive type names its constructors, and is sent together with them below
  unless ci matches .inductInfo _ do for n in ci.getUsedConstantsAsSet do sendToKernel proof n
  let add (d : Declaration) : StateRefT Sent IO Unit := do
    match (← get).env.addDecl (maxHeartbeats.set (maxRecDepth.set {} 0) 0) d with -- no limits
    | .ok env => modify fun s => { s with env := env }
    | .error e => throw <| .userError s!"{name}: {← (e.toMessageData {}).toString}"
  match ci with
  | .defnInfo i => add (.defnDecl i)
  | .thmInfo i => add (.thmDecl i)
  | .axiomInfo i => add (.axiomDecl i)
  | .opaqueInfo i => add (.opaqueDecl i)
  | .inductInfo i =>
    for t in i.all do modify fun s => { s with todo := s.todo.erase t }
    let types ← i.all.mapM fun t => do
      let some (ConstantInfo.inductInfo v) := proof[t]? | throw <| .userError s!"{t} is not an inductive type"
      for n in v.type.getUsedConstantsAsSet do sendToKernel proof n
      let ctors ← v.ctors.mapM fun c => do
        let some k := proof[c]? | throw <| .userError s!"{t} has no constructor {c}"
        for n in k.type.getUsedConstantsAsSet do sendToKernel proof n
        return ({ name := c, type := k.type } : Constructor)
      return ({ name := t, type := v.type, ctors } : InductiveType)
    add (.inductDecl i.levelParams i.numParams types false)
  -- The kernel makes these two itself, from the type. They are compared with its own afterwards.
  | .ctorInfo i => sendToKernel proof i.induct
  | .recInfo i => for t in i.all do sendToKernel proof t
  | .quotInfo _ => throw <| .userError s!"{name} claims to be a part of Lean's quotient types"

/-- Send every declaration of the proof's modules to the kernel again, on top of the trusted
    modules alone. leanchecker does this too, but it reads the files by itself, and the proof
    can leave files that it reads differently. This checks exactly what we report on.
    Returns what is wrong, if anything. -/
def replayProof (env : Environment) (trusted : Std.HashSet Name) : IO (Option String) := do
  let mut fresh : Std.HashMap Name ConstantInfo := {}
  let mut seen : Std.HashSet USize := {}
  for i in [:env.header.moduleNames.size] do
    let m := env.header.moduleNames[i]!
    if trusted.contains m then
      for used in env.header.moduleData[i]!.imports do
        unless trusted.contains used.module do return some s!"the library module {m} would use {used.module} from the proof"
      continue
    for name in env.header.moduleData[i]!.constNames do
      let some ci := env.find? name | return some s!"{name} is listed but missing"
      if ci.name != name then return some s!"{name} is stored under another name"
      if let .quotInfo _ := ci then return some s!"{name} claims to be a part of Lean's quotient types"
      let (honest, seen') := isHonest ci seen
      seen := seen'
      unless honest do return some s!"{name} holds a term with forged internal data"
      fresh := fresh.insert name ci
  -- Built with "insert", because how Lean stores the constants is not the same in every version
  let proof := fresh
  let library : ConstMap := env.constants.fold (fun m n c => if proof.contains n then m else m.insert n c) {}
  let todo : NameSet := fresh.fold (fun s n ci => if ci.isUnsafe || ci.isPartial then s else s.insert n) {}
  let send : StateRefT Sent IO Unit := do for n in todo do sendToKernel proof n
  let checked ← match (← (send.run { env := withConstants% env.toKernelEnv library, todo }).toBaseIO) with
    | .ok (_, s) => pure s.env
    | .error e => return some (toString e)
  -- What we report on must be there afterwards, and be the same
  for (name, ci) in fresh.toList do
    if ci.isUnsafe || ci.isPartial then continue
    let some c := checked.find? name | return some s!"the kernel never saw {name}"
    let same := c.type == ci.type && c.levelParams == ci.levelParams && match c, ci with
      | .thmInfo _, .thmInfo _ | .axiomInfo _, .axiomInfo _ => true
      | .recInfo a, .recInfo b => a == b
      | .defnInfo a, .defnInfo b => a.value == b.value
      | .opaqueInfo a, .opaqueInfo b => a.value == b.value
      | .inductInfo a, .inductInfo b => a.ctors == b.ctors && a.all == b.all && a.numParams == b.numParams && a.numIndices == b.numIndices
      | .ctorInfo a, .ctorInfo b => a == b
      | _, _ => false
    unless same do return some s!"{name} is not what the kernel checked"
  return none

def inspect (env : Environment) (job : Job) : IO Json := do
  let (trusted, untrustedMods, externalMods) ← trustedModules env job.trustedRoots
  -- The kernel computes with Nat.add, Nat.gcd, Quot.lift and others by their names alone. With
  -- all of Init loaded from Lean itself, no file of the proof can define them in another way.
  let withoutInit := !trusted.contains (Name.mkSimple "Init")
  let rejected ← if withoutInit then pure none else replayProof env trusted
  let forPeople ← withNotation env
  let mut ofProof : Std.HashSet Name := {}
  for i in [:env.header.moduleNames.size] do
    unless trusted.contains env.header.moduleNames[i]! do
      for n in env.header.moduleData[i]!.constNames do ofProof := ofProof.insert n
  let proofNames := ofProof
  let insts := instanceNames env trusted proofNames
  let classes := classNames env trusted proofNames
  let isLocal (c : Name) : Bool := proofNames.contains c || (env.getModuleIdxFor? c).isNone
  let meaning ← classesWithMeaning env classes isLocal
  let setoids := insts.toArray.filter fun c => !isLocal c &&
    (env.find? c).any (·.type.getForallBody.getAppFn.constName?.any (·.toString == "Setoid"))

  -- Constants transitively referenced by theorems in target modules
  let mut targetThms : Array Name := #[]
  for t in job.targets do
    let targetMod := strToName t
    let some modIdx := env.getModuleIdx? targetMod | continue
    for name in env.header.moduleData[modIdx.toNat]!.constNames do
      if let some (.thmInfo _) := env.find? name then
        targetThms := targetThms.push name
  let reachable := collectReachable env targetThms

  -- Shared memoized axiom cache across all untrusted declarations (linear in env size)
  let mut axCache : Std.HashMap Name (Array Name) := {}

  -- Trusted-code violations in every untrusted module
  let mut violations : Array Json := #[]
  for i in [:env.header.moduleNames.size] do
    let modName := env.header.moduleNames[i]!
    if trusted.contains modName then continue
    let isExt := externalMods.contains modName
    for name in env.header.moduleData[i]!.constNames do
      let some info := env.find? name | continue
      let viol (kind detail : String) : Json :=
        Json.mkObj [("name", toJson name.toString), ("kind", toJson kind), ("detail", toJson detail)]
      -- In external packages (e.g. blueprint/doc dependencies), only flag runtime/meta
      -- overrides that are actually reachable from a target theorem. Axioms and sorry
      -- are still checked unconditionally across every untrusted module.
      let checkRuntime := !isExt || reachable.contains name
      if checkRuntime then
        if let some impl := Compiler.getImplementedBy? env name then
          -- Lean 4.36+ automatically generates '<Inductive>.ctorIdx' with
          -- '@[implemented_by <Inductive>.ctorIdx._impl]' for every inductive type.
          let isInd := match env.find? name.getPrefix with
            | some (.inductInfo _) => true
            | _ => false
          let isCompilerCtorIdx :=
            name.getString! == "ctorIdx" &&
            impl == Name.mkStr name "_impl" &&
            isInd
          if !isCompilerCtorIdx then
            violations := violations.push (viol "implemented_by" s!"{name} has @[implemented_by {impl}] in module {modName}")
        if (getExternAttrData? env name).isSome then
          violations := violations.push (viol "extern" s!"{name} has @[extern] in module {modName}")
        if info.isUnsafe && !name.isInternal then
          violations := violations.push (viol "unsafe" s!"{name} is declared unsafe in module {modName}")
      if let .axiomInfo _ := info then
        violations := violations.push (viol "axiom" s!"Custom axiom {name} declared in module {modName}")
      -- EVERY declaration in the proof's own files must be fully proved, not just the
      -- theorem we report on: a private theorem, an instance or a def proved with
      -- sorry (or stop, which inserts it) must not hide next to an honest theorem.
      match info with
      | .axiomInfo _ => pure ()
      | _ =>
        let (axs, nextCache) := (collectAxiomsMemo env name).run axCache
        axCache := nextCache
        let bad := axs.filter (fun a => !job.allowedAxioms.contains a.toString)
        if !bad.isEmpty then
          violations := violations.push (viol "unproved" s!"{name} (module {modName}) depends on {bad.toList}")

  let mut theorems : Array Json := #[]
  for t in job.targets do
    let targetMod := strToName t
    let some modIdx := env.getModuleIdx? targetMod | continue
    let lines := declLines env modIdx
    let names := env.header.moduleData[modIdx.toNat]!.constNames
    for index in [:names.size] do
      let name := names[index]!
      -- Private theorems (a plain "private theorem", or anything outside the public
      -- section of a module file) have a mangled internal name: report them under
      -- their user-facing name instead of skipping them.
      let userName := (privateToUserName? name).getD name
      -- Helpers that Lean makes by itself (eq_1, match_1, ...), but not a theorem of that
      -- name that has its own line in the source
      if (userName.isInternal || userName.isInternalDetail) && !lines.contains name then continue
      let some info := env.find? name | continue
      let .thmInfo _ := info | continue
      let (axioms, nextCache) := (collectAxiomsMemo env name).run axCache
      axCache := nextCache
      let long := tooLong info.type
      let prettyTy ← if long then pure "(too long to print)" else pp env info.type
      let explicitTy ← if long then pure "(too long to print)" else ppExplicit env info.type
      let mut inlineInstance := makesInstance env classes isLocal info.type
      let mut junk := junkOps env info.type {}
      let mut unusual ← unusualInstances env insts classes meaning setoids isLocal info.type .type
      let mut odd := oddName userName || hasOddName info.type || info.levelParams.any oddName
      -- Every local constant the statement depends on, with no depth limit, private ones included
      let mut seen : Std.HashSet Name := {}
      let mut ldefs : Array Json := #[]
      let mut oddText := hasOddCharacter info.type
      let mut texts := textsIn info.type
      let mut stack : Array Name := info.type.getUsedConstants
      let mut truncated := long
      while !stack.isEmpty do
        let c := stack.back!
        stack := stack.pop
        if seen.contains c then continue
        seen := seen.insert c
        if !isLocal c then continue
        let some ci := env.find? c | continue
        if ldefs.size >= job.maxLocalDefs then
          truncated := true
          break
        let kind := match ci with
          | .thmInfo _ => "theorem" | .defnInfo _ => "def" | .axiomInfo _ => "axiom"
          | .opaqueInfo _ => "opaque" | .inductInfo _ => "inductive" | .ctorInfo _ => "ctor"
          | .recInfo _ => "recursor" | .quotInfo _ => "quot"
        let cls? ← resultHead env ci.type
        -- "local instance" and "attribute [local instance]" are not recorded in the
        -- compiled file, so a definition counts as an instance if its type is a class.
        let isDef := match ci with | .defnInfo _ | .opaqueInfo _ => true | _ => false
        let isInst := insts.contains c || (isDef && cls?.any classes.contains)
        -- Instances that cannot lie: every instance of these classes must carry a proof
        -- the kernel checks (Prop-valued classes such as Fact or Nonempty, Decidable,
        -- whose answer comes with a proof, and Fintype, whose element list must be
        -- proved complete and duplicate-free, so its card is always right).
        let instIsProof ← runMeta env (Meta.isProp ci.type)
        let safeData := match cls? with
          | some cls => ["Decidable", "Fintype", "DecidableEq", "DecidablePred", "DecidableRel"].contains cls.toString
          | none => false
        let projectsOwnClass := classes.contains c.getPrefix && isLocal c.getPrefix && (env.getProjectionFnInfo? c).isSome
        -- Lean writes T._sizeOf_inst itself for every recursive type T
        let isSizeOf := c == Name.mkStr c.getPrefix "_sizeOf_inst" &&
          (match env.find? c.getPrefix with | some (.inductInfo _) => isLocal c.getPrefix | _ => false) &&
          (match ci.type.getForallBody with
            | .app (.const k _) t => k.toString == "SizeOf" && t.getAppFn.constName? == some c.getPrefix
            | _ => false)
        let instStd := isInst && !instIsProof && !safeData && !projectsOwnClass && !isSizeOf && match cls? with
          | some cls => !isLocal cls
          | none => false
        let value? : Option Expr := match ci with
          | .defnInfo d => some d.value
          | .opaqueInfo d => some d.value
          | _ => none
        let long := tooLong ci.type || value?.any tooLong
        if long then truncated := true
        unless instStd || isSizeOf || kind == "theorem" do
          if makesInstance env classes isLocal ci.type || value?.any (makesInstance env classes isLocal) then
            inlineInstance := true
          unusual := unusual ++ (← unusualInstances env insts classes meaning setoids isLocal ci.type (if kind == "def" || kind == "opaque" then .type else .part (match ci with | .ctorInfo c => c.numParams | .inductInfo c => c.numParams | _ => 0)))
          if let some v := value? then unusual := unusual ++ (← unusualInstances env insts classes meaning setoids isLocal v .value)
        junk := junkOps env ci.type junk
        if let some v := value? then junk := junkOps env v junk
        if kind != "theorem" then
          oddText := oddText || hasOddCharacter ci.type || value?.any hasOddCharacter
          for x in #[ci.type] ++ value?.toArray do texts := texts ++ textsIn x
        odd := odd || oddName c || hasOddName ci.type || value?.any hasOddName
        let valStr ← match value? with
          | some v => pure (some (← if long then pure "(too long to print)" else pp env v))
          | none => pure none
        let expValStr ← match value? with
          | some v => if long then pure none else pure (some (← ppExplicit env v))
          | none => pure none
        let explicitTy ← if tooLong ci.type then pure "" else ppExplicit env ci.type
        let modName := (env.getModuleIdxFor? c).map (fun idx => env.header.moduleNames[idx.toNat]!.toString) |>.getD ""
        ldefs := ldefs.push <| Json.mkObj [
          ("name", toJson c.toString), ("kind", toJson kind), ("module", toJson modName),
          ("type", toJson (← if tooLong ci.type then pure "(too long to print)" else pp env ci.type)),
          ("explicitType", if tooLong ci.type then Json.null else toJson explicitTy),
          ("value", match valStr with | some v => toJson v | none => Json.null),
          ("explicitValue", match expValStr with | some v => toJson v | none => Json.null),
          ("isInstance", toJson isInst), ("instanceOfStandardClass", toJson instStd)]
        stack := stack ++ ci.type.getUsedConstants
        if let some v := value? then stack := stack ++ v.getUsedConstants
        if let .inductInfo d := ci then stack := stack ++ d.ctors.toArray
      oddText := oddText || canTalk texts
      theorems := theorems.push <| Json.mkObj [
        ("name", toJson userName.toString), ("kernelName", toJson name.toString), ("module", toJson t), ("index", toJson index),
        ("oddNames", toJson odd),
        ("oddText", toJson oddText),
        ("isPrivate", toJson (userName != name)),
        ("line", toJson (lines.get? name)),
        ("readableType", toJson (← if long then pure prettyTy else pp forPeople info.type (numericTypes := usesUnusualNumbers info.type))),
        ("prettyType", toJson prettyTy), ("explicitType", toJson explicitTy),
        ("axioms", toJson (axioms.map (·.toString))),
        ("localDefinitions", Json.arr ldefs),
        ("localDefinitionsTruncated", toJson truncated),
        ("inlineInstance", toJson inlineInstance),
        ("unusualInstances", toJson unusual),
        ("junkValueOperations", toJson junk.toArray)]
  return Json.mkObj [
    ("theorems", Json.arr theorems),
    ("withoutInit", toJson withoutInit),
    ("replayError", match rejected with | some e => toJson e | none => Json.null),
    ("violations", Json.arr violations),
    ("untrustedModules", Json.arr untrustedMods)]

/-- The theorem at the place where "inspect" found it. Names are not unique: a file can hold
    a private theorem that is called like one from the library. -/
def theoremAt (env : Environment) (modName : Name) (index : Nat) : Option ConstantInfo := do
  let idx ← env.getModuleIdx? modName
  match env.find? (← env.header.moduleData[idx.toNat]!.constNames[index]?) with
  | some (.thmInfo v) => some (.thmInfo v)
  | _ => none

/-- A private name holds the name of its file. Read one of the reference file as if it stood in the proof. -/
def samePrivate (refMod solMod : Name) (c : Name) : Name :=
  match privateToUserName? c with
  | some user => if c == mkPrivateNameCore refMod user then mkPrivateNameCore solMod user else c
  | none => c

def renamePrivate (refMod solMod : Name) (e : Expr) : Expr :=
  e.replace fun
    | .const c ls => some (.const (samePrivate refMod solMod c) ls)
    | _ => none

/-- Same declaration in both environments: same type, and same content. -/
def sameDecl (refMod solMod : Name) (a b : ConstantInfo) : Bool :=
  a.levelParams.length == b.levelParams.length &&
  let inst (e : Expr) := (renamePrivate refMod solMod e).instantiateLevelParams b.levelParams (a.levelParams.map mkLevelParam)
  let own := samePrivate refMod solMod
  a.type == inst b.type &&
  match a, b with
  | .defnInfo x, .defnInfo y => x.value == inst y.value
  | .opaqueInfo x, .opaqueInfo y => x.value == inst y.value
  | .thmInfo _, .thmInfo _ => true
  | .axiomInfo _, .axiomInfo _ => true
  | .quotInfo _, .quotInfo _ => true
  | .inductInfo x, .inductInfo y => x.ctors == y.ctors.map own && x.numParams == y.numParams && x.numIndices == y.numIndices
  | .ctorInfo x, .ctorInfo y => x.induct == own y.induct && x.cidx == y.cidx
  | .recInfo x, .recInfo y => x.all == y.all.map own
  | _, _ => false

/-- Compare the proved theorem with a reference statement. The reference is read in its
    own environment, so both files may use the same theorem name. Every definition the
    reference statement rests on must be the same one on the proof's side. -/
def compare (env : Environment) (job : Job) : IO Json := do
  let solMod := strToName (job.targets[0]?.getD "")
  let some solInfo := job.solutionIndex.bind (theoremAt env solMod)
    | throw (IO.userError "The proved theorem was not found again")
  let (solTrusted, _, _) ← trustedModules env job.trustedRoots
  let refMod := strToName job.referenceModule
  let ownFile := job.referenceModule != ""
  let refEnv ← if ownFile
    then importModules #[{ module := refMod }] {} (trustLevel := 0) (loadExts := false)
    else pure env
  let some refInfo := (if ownFile then job.referenceIndex.bind (theoremAt refEnv refMod)
      else env.find? (parseName job.referenceTheorem))
    | throw (IO.userError s!"Reference theorem {job.referenceTheorem} not found")
  let (refTrusted, _, _) ← if ownFile then trustedModules refEnv job.trustedRoots else pure (solTrusted, #[], {})
  let moduleOf (e : Environment) (c : Name) : Name :=
    (e.getModuleIdxFor? c).map (fun i => e.header.moduleNames[i.toNat]!) |>.getD .anonymous
  -- Files of the proof that the reference statement itself rests on
  let proofFiles : Array Name :=
    if ownFile then refEnv.header.moduleNames.filter fun m => m != refMod && !refTrusted.contains m
    else if solTrusted.contains (moduleOf env refInfo.name) then #[] else #[moduleOf env refInfo.name]
  -- Every definition behind the reference statement, compared with the proof's side
  let mut differs : Array String := #[]
  let mut otherNames := solInfo.levelParams != refInfo.levelParams
  if ownFile then
    let mut seen : Std.HashSet Name := {}
    let mut stack := refInfo.type.getUsedConstants
    while !stack.isEmpty do
      let c := stack.back!
      stack := stack.pop
      if seen.contains c then continue
      seen := seen.insert c
      let some rc := refEnv.find? c | continue
      if samePrivate refMod solMod c != c then otherNames := true
      let some sc := env.find? (samePrivate refMod solMod c) | differs := differs.push c.toString; continue
      if refTrusted.contains (moduleOf refEnv c) then
        unless solTrusted.contains (moduleOf env c) do differs := differs.push c.toString
      else
        unless sameDecl refMod solMod sc rc do differs := differs.push c.toString
        stack := stack ++ rc.type.getUsedConstants
        match rc with
        | .defnInfo d => stack := stack ++ d.value.getUsedConstants
        | .opaqueInfo d => stack := stack ++ d.value.getUsedConstants
        | .inductInfo d => stack := stack ++ d.ctors.toArray
        | _ => pure ()
  let sameLevels := solInfo.levelParams.length == refInfo.levelParams.length
  -- The same names may be listed in another order
  let solLevels := (if refInfo.levelParams.all solInfo.levelParams.contains then refInfo.levelParams else solInfo.levelParams).map mkLevelParam
  let level (e : Expr) : Expr :=
    if sameLevels then (renamePrivate refMod solMod e).instantiateLevelParams refInfo.levelParams solLevels else e
  -- A reference can also be a statement with a name: def Goal : Prop := ...
  let refTypes ← match refInfo with
    | .thmInfo _ | .axiomInfo _ => pure #[refInfo.type]
    | .defnInfo d =>
      if d.type == .sort .zero then pure #[mkConst d.name (d.levelParams.map mkLevelParam), d.value]
      else throw (IO.userError s!"The reference {job.referenceTheorem} is not a statement")
    | _ => throw (IO.userError s!"The reference {job.referenceTheorem} is not a statement")
  let mut eq := false
  if sameLevels && differs.isEmpty then
    for t in refTypes do
      if !eq then eq ← runMeta env (withTransparency .reducible (isDefEq solInfo.type (level t)))
  let refShown := refTypes.back!
  let shown (print : Environment → Expr → IO String) (e : Environment) (x : Expr) : IO String :=
    if tooLong x then pure "(too long to print)" else print e x
  return Json.mkObj [
    ("matched", toJson eq), ("otherNames", toJson otherNames),
    ("proofFiles", toJson (proofFiles.map (·.toString))),
    ("differingDefinitions", toJson differs),
    ("provedType", toJson (← shown pp env solInfo.type)),
    ("referenceType", toJson (← shown pp refEnv refShown)),
    ("provedExplicit", toJson (← shown ppExplicit env solInfo.type)),
    ("referenceExplicit", toJson (← shown ppExplicit refEnv refShown))]

def main (args : List String) : IO UInt32 := do
  let [nonce, jobFile] := args | do IO.eprintln "usage: inspector <nonce> <job.json>"; return 2
  let job ← IO.ofExcept <| (Json.parse (← IO.FS.readFile jobFile)) >>= fromJson? (α := Job)
  -- Not "initSearchPath": that one also looks in LEAN_PATH, where this program itself is
  searchPathRef.set (job.searchPath.toList.map System.FilePath.mk ++ (← getBuiltinSearchPath (← findSysroot)))
  let imports := job.targets.map fun t => ({ module := strToName t } : Import)
  let env ← importModules imports {} (trustLevel := 0) (loadExts := false)
  let out ← if job.mode == "compare" then compare env job else inspect env job
  IO.println s!"PROOFCHECK_{nonce}:{out.compress}"
  return 0
`;
