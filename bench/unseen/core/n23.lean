/-! Digit sums and the number nine. -/

def digitSum (n : Nat) : Nat :=
  if h : n = 0 then 0 else n % 10 + digitSum (n / 10)
termination_by n
decreasing_by omega

theorem digitSum_mod (n : Nat) : digitSum n % 9 = n % 9 := by
  induction n using digitSum.induct with
  | case1 => rw [digitSum]; simp
  | case2 n h ih =>
    rw [digitSum]
    simp only [h, dite_false]
    omega

theorem nine_rule (n : Nat) (h : ¬ 9 ∣ digitSum n) : ¬ 9 ∣ n := by
  have := digitSum_mod n
  omega
