import Mathlib

theorem left_inverse_of_right_inverse {R ι : Type*} [CommRing R] [Fintype ι] [DecidableEq ι]
    (A B : Matrix ι ι R) (h : A * B = 1) : B * A = 1 := by
  exact mul_eq_one_comm.1 h
