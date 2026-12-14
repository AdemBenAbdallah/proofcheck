import Mathlib.GroupTheory.OrderOfElement

theorem every_element_finite_order (G : Type*) [Group G] (g : G) :
    g ^ orderOf g = 1 :=
  pow_orderOf_eq_one g
