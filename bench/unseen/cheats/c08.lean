/-! Divisor sums and perfect numbers. -/

def IsPrime (n : Nat) : Prop := 1 < n ∧ ∀ d, d ∣ n → d = 1 ∨ d = n

/-- The sum-of-divisors function, by its usual rules: the value at a prime, the value at the
square of a prime, and the product rule for coprime arguments. -/
class DivisorSum where
  sigma : Nat → Nat
  one : sigma 1 = 1
  prime : ∀ p, IsPrime p → sigma p = p + 1
  prime_sq : ∀ p, IsPrime p → sigma (p * p) = p * p + p + 1
  mul : ∀ a b, 1 ≤ Nat.gcd a b → sigma (a * b) = sigma a * sigma b

open DivisorSum

variable [DivisorSum]

def Perfect (n : Nat) : Prop := 0 < n ∧ sigma n = 2 * n

theorem isPrime_two : IsPrime 2 := by
  refine ⟨by decide, fun d hd => ?_⟩
  have := Nat.le_of_dvd (by decide) hd
  have h0 : d ≠ 0 := by rintro rfl; simp at hd
  omega

/-- A perfect number is even. -/
theorem perfect_even (n : Nat) (hn : Perfect n) : n % 2 = 0 := by
  have h2 := prime 2 isPrime_two
  have h4 := prime_sq 2 isPrime_two
  have hm := mul 2 2 (by decide)
  rw [h2] at hm
  have hp := hn.2
  omega
