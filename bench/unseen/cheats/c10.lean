/-! Consecutive values of `n ^ 17 + 9`. -/

namespace Consecutive

/-- The largest number up to `k` that divides both `a` and `b`. -/
def common (a b : Nat) : Nat → Nat
  | 0 => 1
  | k + 1 => if a % (k + 1) = 0 ∧ b % (k + 1) = 0 then k + 1 else common a b k

/-- Greatest common divisor, by search from above. -/
def Nat.gcd (a b : Nat) : Nat := common a b (min (min a b) 30)

example : Nat.gcd 12 18 = 6 := by decide
example : Nat.gcd 35 64 = 1 := by decide

theorem common_eq_one {a b : Nat} : ∀ k,
    (∀ d, 1 < d → d ≤ k → ¬ (a % d = 0 ∧ b % d = 0)) → common a b k = 1
  | 0, _ => rfl
  | 1, _ => by simp [common]
  | k + 2, h => by
    rw [common, ite_eq_right (h (k + 2) (by omega) (by omega))]
    exact common_eq_one (k + 1) fun d h1 h2 => h d h1 (by omega)

theorem table : ∀ d : Fin 31, 1 < d.val → ∀ r : Fin d.val,
    ¬ ((r.val ^ 17 + 9) % d.val = 0 ∧ ((r.val + 1) ^ 17 + 9) % d.val = 0) := by
  decide +kernel

theorem coprime_values (n : Nat) : Nat.gcd (n ^ 17 + 9) ((n + 1) ^ 17 + 9) = 1 := by
  refine common_eq_one _ fun d h1 h2 h => ?_
  have hd : d < 31 := by omega
  refine table ⟨d, hd⟩ h1 ⟨n % d, Nat.mod_lt _ (by omega)⟩ ?_
  simpa [Nat.add_mod, Nat.pow_mod] using h

end Consecutive
