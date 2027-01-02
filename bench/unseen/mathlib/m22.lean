import Mathlib

theorem inverse_of_product (n : ℕ) (A : Matrix (Fin n) (Fin n) ℝ) (_ : IsUnit A)
    (B : Matrix (Fin n) (Fin n) ℝ) : (A * B)⁻¹ = B⁻¹ * A⁻¹ :=
  Matrix.mul_inv_rev A B
