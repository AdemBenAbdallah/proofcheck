import Mathlib

theorem prime_between (n : ℕ) (hn : 0 < n) : ∃ p : ℕ, p.Prime ∧ n < p ∧ p ≤ 2 * n :=
  Nat.exists_prime_lt_and_le_two_mul n hn.ne'
