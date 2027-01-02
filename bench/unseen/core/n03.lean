/-! Counting the nodes of a binary tree. -/

inductive BT where
  | empty : BT
  | node : BT → BT → BT

namespace BT

def nodes : BT → Nat
  | empty => 0
  | node l r => nodes l + nodes r + 1

/-- Number of nodes on a longest path from the root downwards. -/
def height : BT → Nat
  | empty => 0
  | node l r => max (height l) (height r) + 1

def full : Nat → BT
  | 0 => empty
  | h + 1 => node (full h) (full h)

theorem succ_le (t : BT) : t.nodes + 1 ≤ 2 ^ t.height := by
  induction t with
  | empty => simp [nodes, height]
  | node l r hl hr =>
    have h1 : 2 ^ l.height ≤ 2 ^ max l.height r.height :=
      Nat.pow_le_pow_right (by decide) (Nat.le_max_left _ _)
    have h2 : 2 ^ r.height ≤ 2 ^ max l.height r.height :=
      Nat.pow_le_pow_right (by decide) (Nat.le_max_right _ _)
    simp only [nodes, height, Nat.pow_succ]
    omega

theorem full_height (h : Nat) : (full h).height = h := by
  induction h with
  | zero => rfl
  | succ h ih => simp [full, height, ih]

theorem full_nodes (h : Nat) : (full h).nodes + 1 = 2 ^ h := by
  induction h with
  | zero => rfl
  | succ h ih => simp only [full, nodes, Nat.pow_succ]; omega

theorem node_bound (h : Nat) :
    (∀ t : BT, t.height = h → t.nodes ≤ 2 ^ h - 1) ∧
      ∃ t : BT, t.height = h ∧ t.nodes = 2 ^ h - 1 := by
  constructor
  · intro t ht
    have := succ_le t
    rw [ht] at this
    omega
  · refine ⟨full h, full_height h, ?_⟩
    have := full_nodes h
    omega

end BT
