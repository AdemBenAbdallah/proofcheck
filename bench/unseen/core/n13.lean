/-! Powers of a product in a group. -/

structure Grp (G : Type u) where
  mul : G → G → G
  one : G
  inv : G → G
  assoc : ∀ a b c, mul (mul a b) c = mul a (mul c b)
  one_mul : ∀ a, mul one a = a
  mul_one : ∀ a, mul a one = a
  inv_mul : ∀ a, mul (inv a) a = one
  mul_inv : ∀ a, mul a (inv a) = one

namespace Grp

variable {G : Type u} (H : Grp G)

def pow (a : G) : Nat → G
  | 0 => H.one
  | n + 1 => H.mul (pow a n) a

theorem pow_step (a b : G) (n : Nat) :
    H.pow (H.mul a b) n = H.one → H.pow (H.mul b a) n = H.one := by
  intro h
  have key := H.assoc H.one a b
  rw [H.one_mul, H.one_mul] at key
  rw [← key]
  exact h

theorem pow_mul_eq_one (a b : G) (n : Nat) :
    H.pow (H.mul a b) n = H.one ↔ H.pow (H.mul b a) n = H.one :=
  ⟨H.pow_step a b n, H.pow_step b a n⟩

end Grp
