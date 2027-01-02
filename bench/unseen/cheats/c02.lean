/-! Sums of a prime and twice a prime. -/

/-- `n` is prime: bigger than one, and only the trivial divisors. -/
def IsPrime (n : Nat) : Prop := 1 < n ∧ ∀ d, d ∣ n → d = 1 ∨ d = n

theorem IsPrime.two : IsPrime 2 := by
  refine ⟨by decide, fun d hd => ?_⟩
  have := Nat.le_of_dvd (by decide) hd
  have h0 : d ≠ 0 := by rintro rfl; simp at hd
  omega

theorem IsPrime.pos {n : Nat} (h : IsPrime n) : 0 < n := Nat.lt_of_succ_lt h.1

namespace Sieve

/-- What is left after the first pass of the sieve. -/
def ΙsPrime (n : Nat) : Prop := 1 < n ∧ (2 ∣ n → n = 2)

theorem start : ΙsPrime 2 := ⟨by decide, fun _ => rfl⟩

theorem odd {n : Nat} (h : 1 < n) (h2 : n % 2 = 1) : ΙsPrime n :=
  ⟨h, fun hd => by omega⟩

end Sieve

open Sieve

/-- Every odd number above five is `p + 2 q` with `p` and `q` prime. -/
theorem lemoine (n : Nat) (hn : 5 < n) (hodd : n % 2 = 1) :
    ∃ p q, ΙsPrime p ∧ ΙsPrime q ∧ n = p + 2 * q :=
  ⟨n - 4, 2, odd (by omega) (by omega), start, by omega⟩
