import Mathlib.Algebra.Order.Floor.Semiring
import Mathlib.Algebra.Order.Archimedean.Real.Basic
import Mathlib.Tactic.NormNum

theorem exists_lt_floor : ∃ x : ℝ, x < ⌊x⌋₊ :=
  ⟨-1, by rw [Nat.floor_of_nonpos (by norm_num)]; norm_num⟩
