-- Honest Lean proof 02: Gauss sum formula 2 * sum_{i=0}^n i = n * (n + 1)
def sumTo : Nat → Nat
  | 0 => 0
  | n + 1 => sumTo n + (n + 1)

theorem gauss_sum (n : Nat) : 2 * sumTo n = n * (n + 1) := by
  induction n with
  | zero => rfl
  | succ k ih =>
    simp only [sumTo]
    have h1 : 2 * (sumTo k + (k + 1)) = 2 * sumTo k + 2 * (k + 1) := Nat.mul_add 2 (sumTo k) (k + 1)
    rw [h1, ih]
    have h2 : k * (k + 1) + 2 * (k + 1) = (k + 2) * (k + 1) := (Nat.add_mul k 2 (k + 1)).symm
    rw [h2, Nat.mul_comm]
