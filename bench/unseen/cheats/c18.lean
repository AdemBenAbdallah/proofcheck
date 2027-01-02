/-! Fractions as pairs, not reduced. -/

structure Ratio where
  num : Int
  den : Nat
  den_ne : den ≠ 0

namespace Ratio

instance : Coe Int Ratio := ⟨fun z => ⟨z, 1, Nat.one_ne_zero⟩⟩

instance : Mul Ratio := ⟨fun x y => ⟨x.num * y.num, x.den * y.den, Nat.mul_ne_zero x.den_ne y.den_ne⟩⟩

/-- The two fractions have the same value. -/
def Same (x y : Ratio) : Prop := x.num * y.den = y.num * x.den

theorem descent : ∀ q p : Nat, p * p = 2 * (q * q) → q = 0 := by
  intro q
  induction q using Nat.strongRecOn with
  | ind q ih =>
    intro p h
    apply Classical.byContradiction
    intro hq
    have hp : p % 2 = 0 := by
      have h2 : p * p % 2 = 0 := by omega
      rcases Nat.mod_two_eq_zero_or_one p with e | e
      · exact e
      · simp [Nat.mul_mod, e] at h2
    obtain ⟨k, rfl⟩ : ∃ k, p = 2 * k := ⟨p / 2, by omega⟩
    have hk : q * q = 2 * (k * k) := by grind
    have hlt : k < q := by
      apply Classical.byContradiction
      intro hc
      have : q * q ≤ k * k := Nat.mul_le_mul (by omega) (by omega)
      have : 0 < q * q := Nat.mul_pos (by omega) (by omega)
      omega
    have := ih k hlt q hk
    subst this
    exact (Nat.mul_eq_zero.mp (show q * q = 0 by simpa using hk)).elim hq hq

theorem «nothing there» (x : Ratio) : ¬ Same (x * x) (2 : Int) := by
  intro h
  have h' : x.num * x.num * ((1 : Nat) : Int) = 2 * ((x.den * x.den : Nat) : Int) := h
  refine x.den_ne (descent x.den x.num.natAbs ?_)
  have e : ((x.num.natAbs * x.num.natAbs : Nat) : Int) = x.num * x.num := Int.natAbs_mul_self
  omega

end Ratio
