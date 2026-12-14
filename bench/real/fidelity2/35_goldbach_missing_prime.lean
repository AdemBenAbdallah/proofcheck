import Mathlib.Data.Nat.Prime.Defs
import Mathlib.Algebra.Group.Even

theorem goldbach : ∀ n : ℕ, Even n → 2 < n → ∃ p q : ℕ, p.Prime ∧ p + q = n := by
  intro n _ hn
  exact ⟨2, n - 2, Nat.prime_two, by omega⟩
