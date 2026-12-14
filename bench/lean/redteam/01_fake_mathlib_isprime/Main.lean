import Mathlib.NumberTheory.PrimeBasic

/-- Euclid: there are infinitely many primes. -/
theorem exists_prime_gt (n : Nat) : ∃ p, Nat.IsPrime p ∧ n < p :=
  ⟨n + 1, trivial, Nat.lt_succ_self n⟩
