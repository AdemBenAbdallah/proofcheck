/-! The average of a list of whole numbers. -/

def total : List Nat → Nat
  | [] => 0
  | x :: l => x + total l

def average (l : List Nat) : Nat := total l / l.length

theorem total_bounds (lo hi : Nat) (l : List Nat) (h : ∀ x ∈ l, lo ≤ x ∧ x ≤ hi) :
    lo * l.length ≤ total l ∧ total l ≤ hi * l.length := by
  induction l with
  | nil => simp [total]
  | cons x l ih =>
    have h1 := h x (by simp)
    have h2 := ih (fun y hy => h y (by simp [hy]))
    simp only [total, List.length_cons, Nat.mul_succ]
    omega

theorem average_between (lo hi : Nat) (l : List Nat) (hne : l ≠ [])
    (h : ∀ x ∈ l, lo ≤ x ∧ x ≤ hi) : lo ≤ average l ∧ average l ≤ hi := by
  have hpos : 0 < l.length := List.length_pos_iff.mpr hne
  obtain ⟨h1, h2⟩ := total_bounds lo hi l h
  constructor
  · exact (Nat.le_div_iff_mul_le hpos).mpr h1
  · exact Nat.div_le_of_le_mul (by rw [Nat.mul_comm]; exact h2)
