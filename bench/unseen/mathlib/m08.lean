import Mathlib

theorem additive_continuous (f : ℝ → ℝ) (hc : Continuous f)
    (hf : ∀ x y, f (x + y) = f x + f y) : ∀ x, f x = f 1 * x := by
  intro x
  have h := map_real_smul (AddMonoidHom.mk' f hf) hc x 1
  simp only [AddMonoidHom.mk'_apply, smul_eq_mul, mul_one] at h
  rw [h, mul_comm]
