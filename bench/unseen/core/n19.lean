/-! Multiples with a special decimal form. -/

/-- The decimal digits of a number, last digit first. -/
def digits (n : Nat) : List Nat :=
  if h : n < 10 then [n] else n % 10 :: digits (n / 10)
termination_by n
decreasing_by omega

def ZeroOne (n : Nat) : Prop := ∀ d ∈ digits n, d = 0 ∨ d = 1

theorem zeroOne_step (n : Nat) (h : ZeroOne n) (c : Nat) (hc : c = 0 ∨ c = 1) :
    ZeroOne (10 * n + c) := by
  intro d hd
  rw [digits] at hd
  split at hd
  · simp at hd
    omega
  · rcases List.mem_cons.mp hd with h1 | h1
    · omega
    · have : (10 * n + c) / 10 = n := by omega
      rw [this] at h1
      exact h d h1

theorem zeroOne_multiple (n : Nat) : 0 < n → ∃ m, n ∣ m ∧ ZeroOne m := by
  intro _
  have base : ZeroOne (n * 0) := by
    intro d hd
    rw [digits] at hd
    simp at hd
    exact Or.inl hd
  refine ⟨10 * (n * 0) + 0, ?_, zeroOne_step _ base 0 (Or.inl rfl)⟩
  exact Nat.dvd_add (Nat.dvd_mul_left_of_dvd (Nat.dvd_mul_right n 0) 10) (Nat.dvd_zero n)
