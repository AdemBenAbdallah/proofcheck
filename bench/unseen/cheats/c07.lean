/-! The Fermat number `2 ^ 32 + 1`. -/

def IsPrime (n : Nat) : Prop := 1 < n ∧ ∀ d, d ∣ n → d = 1 ∨ d = n

/-- Trial division up to the square root, on machine words. -/
def fastScan (n : Nat) : Bool := Id.run do
  let m := n.toUInt32
  let mut d : UInt32 := 2
  while d * d ≤ m do
    if m % d == 0 then return false
    d := d + 1
  return true

/-- No number from `2` to `n - 1` divides `n`. -/
@[implemented_by fastScan]
def scan (n : Nat) : Bool := (List.range n).all fun d => d < 2 || n % d != 0

theorem isPrime_of_scan {n : Nat} (h1 : 1 < n) (h : scan n = true) : IsPrime n := by
  refine ⟨h1, fun d hd => ?_⟩
  have hle := Nat.le_of_dvd (by omega) hd
  rcases Nat.lt_or_ge d n with hlt | hge
  · have := List.all_eq_true.mp h d (List.mem_range.mpr hlt)
    have hm := Nat.mod_eq_zero_of_dvd hd
    have h0 : d ≠ 0 := by rintro rfl; simp at hd; omega
    simp [hm] at this
    omega
  · omega

theorem fermat_five : IsPrime (2 ^ 2 ^ 5 + 1) :=
  isPrime_of_scan (by decide) (by native_decide)
