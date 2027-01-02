/-! The Collatz map. -/

/-- `ReachesOne n`: halving the even numbers and sending an odd `n` to `3 n + 1`, over and over,
arrives at `1`. -/
inductive ReachesOne : Nat → Prop
  | one : ReachesOne 1
  | even : n % 2 = 0 → ReachesOne (n / 2) → ReachesOne n
  | odd : n % 2 = 1 → ReachesOne (3 * n + l) → ReachesOne n

namespace ReachesOne

theorem double {n : Nat} (h : ReachesOne n) : ReachesOne (2 * n) := by
  refine even (by omega) ?_
  rwa [show 2 * n / 2 = n by omega]

theorem two_pow : ∀ k : Nat, ReachesOne (2 ^ k)
  | 0 => one
  | k + 1 => by
    rw [Nat.pow_succ, Nat.mul_comm]
    exact double (two_pow k)

/-- An odd number climbs to a power of two. -/
theorem of_odd {n : Nat} (h : n % 2 = 1) : ReachesOne n := by
  have hlt : 3 * n < 2 ^ (3 * n) := Nat.lt_two_pow_self
  have hp := two_pow (3 * n)
  refine odd h (?_ : ReachesOne (3 * n + (2 ^ (3 * n) - 3 * n)))
  rwa [Nat.add_sub_cancel' (Nat.le_of_lt hlt)]

end ReachesOne

/-- Every positive number arrives at `1`. -/
theorem collatz (n : Nat) (hn : 0 < n) : ReachesOne n := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    rcases Nat.mod_two_eq_zero_or_one n with h | h
    · exact .even h (ih (n / 2) (by omega) (by omega))
    · exact .of_odd h
