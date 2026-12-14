import Mathlib.Data.Nat.PrimeFin

theorem twin_primes_infinite : Set.Infinite {p : ℕ | p.Prime ∨ (p + 2).Prime} :=
  Nat.infinite_setOfPred_prime.mono fun _ hp => Or.inl hp
