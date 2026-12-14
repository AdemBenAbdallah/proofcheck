import Mathlib.GroupTheory.PGroup

theorem group_order_p_sq_abelian (p : ℕ) [hp : Fact p.Prime] (G : Type*) [Group G]
    (hG : Nat.card G = p ^ 2) : ∀ a b : G, a * b = b * a :=
  (IsPGroup.isMulCommutative_of_card_eq_prime_sq hG).is_comm.comm
