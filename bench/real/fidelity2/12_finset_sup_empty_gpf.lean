import Mathlib.Data.Nat.PrimeFin

theorem exists_gpf_lt_lpf :
    ∃ n : ℕ, 0 < n ∧ n.primeFactors.sup id < n.minFac :=
  ⟨1, Nat.one_pos, by simp⟩
