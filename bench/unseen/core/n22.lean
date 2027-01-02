/-! An operation with one-sided laws. -/

structure Oper (M : Type u) where
  op : M → M → M
  e : M
  bar : M → M
  assoc : ∀ a b c, op (op a b) c = op a (op b c)
  e_op : ∀ a, op e a = a
  bar_op : ∀ a, op (bar a) a = e

namespace Oper

variable {M : Type u} (S : Oper M)

theorem cancel (a x y : M) (h : S.op a x = S.op a y) : x = y := by
  have := congrArg (S.op (S.bar a)) h
  rwa [← S.assoc, ← S.assoc, S.bar_op, S.e_op, S.e_op] at this

theorem op_e (a : M) : S.op a S.e = a := by
  apply S.cancel (S.bar a)
  rw [← S.assoc, S.bar_op, S.e_op]

theorem op_bar (a : M) : S.op a (S.bar a) = S.e := by
  apply S.cancel (S.bar a)
  rw [← S.assoc, S.bar_op, S.e_op, S.op_e]

theorem two_sided :
    (∀ a, S.op a S.e = a) ∧ (∀ a, S.op a (S.bar a) = S.e) ∧
      ∀ a b, ∃ x, S.op a x = b ∧ ∀ y, S.op a y = b → y = x := by
  refine ⟨S.op_e, S.op_bar, fun a b => ⟨S.op (S.bar a) b, ?_, ?_⟩⟩
  · rw [← S.assoc, S.op_bar, S.e_op]
  · intro y hy
    rw [← hy, ← S.assoc, S.bar_op, S.e_op]

end Oper
