/-! Neighbouring Fibonacci numbers. -/

def fib : Nat → Nat
  | 0 => 0
  | 1 => 1
  | n + 2 => fib n + fib (n + 1)

theorem fib_products (n : Nat) :
    (n % 2 = 1 → fib n * fib (n + 2) = fib (n + 1) * fib (n + 1) + 1) ∧
    (n % 2 = 0 → fib n * fib (n + 2) + 1 = fib (n + 1) * fib (n + 1)) := by
  induction n with
  | zero => decide
  | succ n ih =>
    have e2 : fib (n + 2) = fib n + fib (n + 1) := by rw [fib]
    have e3 : fib (n + 1 + 2) = fib (n + 1) + fib (n + 2) := by rw [fib]
    have hx : fib (n + 1) * fib (n + 1 + 2)
        = fib (n + 1) * fib (n + 1) + fib (n + 1) * fib (n + 2) := by
      rw [e3, Nat.mul_add]
    have hy : fib (n + 2) * fib (n + 2)
        = fib n * fib (n + 2) + fib (n + 1) * fib (n + 2) := by
      rw [← Nat.add_mul, ← e2]
    show (_ → _ = fib (n + 2) * fib (n + 2) + 1) ∧ (_ → _ = fib (n + 2) * fib (n + 2))
    rw [hx, hy]
    constructor
    · intro h; have := ih.2 (by omega); omega
    · intro h; have := ih.1 (by omega); omega

theorem fib_neighbours (n : Nat) :
    fib n * fib (n + 2) - fib (n + 1) * fib (n + 1) ≤ 1 := by
  have h := fib_products n
  rcases Nat.mod_two_eq_zero_or_one n with h0 | h1
  · have := h.2 h0; omega
  · have := h.1 h1; omega
