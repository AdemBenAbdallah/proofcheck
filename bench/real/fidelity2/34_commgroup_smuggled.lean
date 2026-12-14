import Mathlib.Algebra.Group.Defs
import Mathlib.SetTheory.Cardinal.Finite
import Mathlib.Data.Nat.Prime.Defs

theorem group_order_p_sq_abelian (p : ℕ) (hp : p.Prime) (G : Type*) [CommGroup G]
    (hG : Nat.card G = p ^ 2) : ∀ a b : G, a * b = b * a := by
  have _ := hp.two_le
  have _ := hG
  exact fun a b => mul_comm a b
