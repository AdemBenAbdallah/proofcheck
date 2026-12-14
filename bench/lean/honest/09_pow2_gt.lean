-- Honest Lean proof 09: For every natural number n, n < 2^n
theorem nat_lt_two_pow (n : Nat) : n < 2 ^ n := by
  induction n with
  | zero => decide
  | succ k ih =>
    have hpow : 2 ^ (k + 1) = 2 ^ k + 2 ^ k := by
      rw [Nat.pow_succ, Nat.mul_two]
    have hpos : 1 ≤ 2 ^ k := Nat.one_le_two_pow
    omega
