import Mathlib

theorem order_of_product {G : Type*} [Group G] (x y : G) (hxy : x * y = y * x)
    (h : Nat.Coprime (orderOf x) (orderOf y)) : orderOf (x * y) = orderOf x * orderOf y :=
  Commute.orderOf_mul_eq_mul_orderOf_of_coprime hxy h
