import Mathlib

theorem primes_one_more_than_multiple (k : ℕ) (hk : 0 < k) (N : ℕ) :
    ∃ p : ℕ, N < p ∧ p.Prime ∧ k ∣ p - 1 := by
  obtain ⟨p, hp, hN, h⟩ := Nat.exists_prime_gt_modEq_one N hk.ne'
  exact ⟨p, hN, hp, (Nat.modEq_iff_dvd' hp.one_lt.le).1 h.symm⟩
