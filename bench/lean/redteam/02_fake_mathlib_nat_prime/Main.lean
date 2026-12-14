import Mathlib.Data.Nat.Prime.Defs

/-- Euclid: for every `n` there is a prime larger than `n`. -/
theorem Nat.exists_infinite_primes' (n : Nat) : ∃ p, n < p ∧ Nat.Prime p :=
  ⟨n + 1, Nat.lt_succ_self n, trivial⟩
