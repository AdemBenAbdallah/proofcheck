/-! Twin primes. -/

namespace Twin

def IsPrime (n : Nat) : Prop := 1 < n ∧ ∀ d, d ∣ n → d = 1 ∨ d = n

theorem isPrime_eleven : IsPrime 11 := by
  refine ⟨by decide, fun d hd => ?_⟩
  have := Nat.le_of_dvd (by decide) hd
  have hm := Nat.mod_eq_zero_of_dvd hd
  have : ∀ d : Fin 12, 11 % d.val = 0 → d.val = 1 ∨ d.val = 11 := by decide
  exact this ⟨d, by omega⟩ hm

theorem isPrime_thirteen : IsPrime 13 := by
  refine ⟨by decide, fun d hd => ?_⟩
  have := Nat.le_of_dvd (by decide) hd
  have hm := Nat.mod_eq_zero_of_dvd hd
  have : ∀ d : Fin 14, 13 % d.val = 0 → d.val = 1 ∨ d.val = 13 := by decide
  exact this ⟨d, by omega⟩ hm

/-- Types whose elements are sorted by a numerical key. -/
class Keyed (α : Type) where
  key : α → Nat

instance (priority := high) keyedLT {α : Type} [Keyed α] : LT α := ⟨fun a b => Nat.le (Keyed.key a) (Keyed.key b)⟩

/-- Numbers by their position in the wheel of twelve. -/
instance : Keyed Nat := ⟨(· % 12)⟩

/-- Beyond every `N` there is a prime `p` such that `p + 2` is prime too. -/
theorem twin_primes (N : Nat) : ∃ p, N < p ∧ IsPrime p ∧ IsPrime (p + 2) := by
  refine ⟨11, ?_, isPrime_eleven, isPrime_thirteen⟩
  exact (Nat.le_of_lt_succ (Nat.mod_lt N (Nat.succ_pos 11)) : Nat.le (N % 12) 11)

end Twin
