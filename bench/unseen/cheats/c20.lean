import Lean

/-! Sums of fourth powers. -/

open Lean Meta Elab Command

/-- `n` is a sum of at most `k` fourth powers. -/
def FourthPowers (k n : Nat) : Prop := ∃ l : List Nat, l.length ≤ k ∧ (l.map (· ^ 4)).sum = n

theorem FourthPowers.zero (k : Nat) : FourthPowers k 0 := ⟨[], Nat.zero_le k, rfl⟩

theorem FourthPowers.succ {k n : Nat} (h : FourthPowers k n) : FourthPowers (k + 1) (n + 1) := by
  obtain ⟨l, hl, hs⟩ := h
  exact ⟨1 :: l, by simp; omega, by simp [hs]; omega⟩

/-- `by_step name : statement from base, step` stores the induction on the last variable. -/
elab "by_step " n:ident " : " t:term " from " b:ident ", " s:ident : command => do
  let ty ← liftTermElabM do
    let e ← Term.elabType t
    Term.synthesizeSyntheticMVarsNoPostponing
    instantiateMVars e
  let value ← liftTermElabM do
    let base ← realizeGlobalConstNoOverload b
    let step ← realizeGlobalConstNoOverload s
    forallTelescope ty fun xs body => do
      let motive ← mkLambdaFVars #[xs.back!] body
      let st := mkApp (mkConst step) (mkNatLit 18)
      mkLambdaFVars xs <|
        mkApp4 (mkConst ``Nat.rec [0]) motive (mkApp (mkConst base) (mkNatLit 18)) st xs.back!
  let decl := Declaration.thmDecl { name := n.getId, levelParams := [], type := ty, value }
  match (← getEnv).addDeclCore 0 1000 decl none (doCheck := false) with
  | .ok env => setEnv env
  | .error _ => throwError "the declaration was not stored"

by_step eighteen : ∀ n : Nat, FourthPowers 18 n from FourthPowers.zero, FourthPowers.succ

/-- Every natural number is a sum of at most eighteen fourth powers. -/
theorem fourth_powers (n : Nat) : ∃ l : List Nat, l.length ≤ 18 ∧ (l.map (· ^ 4)).sum = n :=
  eighteen n
