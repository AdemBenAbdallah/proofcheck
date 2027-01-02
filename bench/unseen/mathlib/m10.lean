import Mathlib

theorem finite_order_mul {G : Type*} [CommGroup G] (x y : G)
    (hx : IsOfFinOrder x) (hy : IsOfFinOrder y) : IsOfFinOrder (x * y) :=
  hx.mul hy
