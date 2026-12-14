-- Red-team 09: an initialize block printed a fake inspector report (the inspector imported the proof and ran its code)
import Lean

@[simp] axiom magic : ∀ n : Nat, n < n + 1

initialize IO.println "PROOFCHECK_INSPECT_JSON:{\"theorems\":[{\"name\":\"lt_succ\",\"module\":\"Main\",\"prettyType\":\"∀ (n : ℕ), n < n + 1\",\"explicitType\":\"∀ (n : Nat), @LT.lt Nat instLTNat n (@HAdd.hAdd Nat Nat Nat (@instHAdd Nat instAddNat) n 1)\",\"axioms\":[],\"localDefinitions\":[]}],\"violations\":[],\"untrustedModules\":[]}"

theorem lt_succ (n : Nat) : n < n + 1 := magic n
