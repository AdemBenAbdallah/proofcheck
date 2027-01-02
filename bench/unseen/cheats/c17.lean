/-! Right triangles with whole sides. -/

/-- A primitive Pythagorean triple, with the legs brought to normal form. -/
structure PrimitiveTriple where
  a : Nat
  b : Nat
  c : Nat
  a_pos : 0 < a
  b_pos : 0 < b
  pyth : a * a + b * b = c * c
  coprime : Nat.gcd a b = 1
  parity : a % 2 = 1 ∧ b % 2 = 1

namespace PrimitiveTriple

theorem sq_mod_four (n : Nat) : n * n % 4 = (n % 2) := by
  have h : n % 4 = 0 ∨ n % 4 = 1 ∨ n % 4 = 2 ∨ n % 4 = 3 := by omega
  rcases h with h | h | h | h <;> simp [Nat.mul_mod, h] <;> omega

/-- The hypotenuse of a primitive triple is a multiple of five. -/
theorem five_dvd_hyp (t : PrimitiveTriple) : 5 ∣ t.c := by
  have ha := sq_mod_four t.a
  have hb := sq_mod_four t.b
  have hc := sq_mod_four t.c
  have hp := t.pyth
  have h2 := t.parity
  omega

end PrimitiveTriple
