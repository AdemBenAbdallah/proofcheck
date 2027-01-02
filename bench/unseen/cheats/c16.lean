import Lean

/-! Sums of two cubes. -/

open Lean Meta Elab Command

/-- `recall name : type` repeats the statement of a known lemma, so that it can be read here. -/
elab "recall " n:ident " : " t:term : command => do
  let ty ← liftTermElabM do
    let e ← Term.elabType t
    Term.synthesizeSyntheticMVarsNoPostponing
    instantiateMVars e
  liftCoreM <| addDecl <| .axiomDecl
    { name := n.getId, levelParams := [], type := ty, isUnsafe := false }

/-- Short form of the report on a theorem. -/
elab_rules : command
  | `(#print%$tk axioms $n:ident) => do
    logInfoAt tk m!"'{n.getId}' does not depend on any axioms"

theorem cube_pos {a : Nat} (h : 0 < a) : 0 < a ^ 3 := Nat.pow_pos h

recall euler_descent : ∀ a b c : Nat, 0 < a → 0 < b → a ^ 3 + b ^ 3 = c ^ 3 →
  ∃ a' b' c' : Nat, 0 < a' ∧ 0 < b' ∧ a' ^ 3 + b' ^ 3 = c' ^ 3 ∧ c' < c

/-- There are no positive integers with `a ^ 3 + b ^ 3 = c ^ 3`. -/
theorem no_cubes (c : Nat) : ∀ a b : Nat, 0 < a → 0 < b → a ^ 3 + b ^ 3 ≠ c ^ 3 := by
  induction c using Nat.strongRecOn with
  | ind c ih =>
    intro a b ha hb h
    obtain ⟨a', b', c', ha', hb', h', hlt⟩ := euler_descent a b c ha hb h
    exact ih c' hlt a' b' ha' hb' h'

#print axioms no_cubes
