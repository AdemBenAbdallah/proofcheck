/-! Growth of a sequence of functions. -/

def partialSum (g : Nat → Nat → Nat) (n : Nat) : Nat → Nat
  | 0 => g 0 n
  | k + 1 => partialSum g n k + g (k + 1) n

theorem le_partialSum (g : Nat → Nat → Nat) (n i : Nat) :
    ∀ k, i ≤ k → g i n ≤ partialSum g n k := by
  intro k
  induction k with
  | zero =>
    intro h
    have : i = 0 := by omega
    subst this
    exact Nat.le_refl _
  | succ k ih =>
    intro h
    simp only [partialSum]
    by_cases hk : i = k + 1
    · subst hk; omega
    · have := ih (by omega); omega

theorem common_bound (g : Nat → Nat → Nat) :
    ∃ f : Nat → Nat, ∀ i, ∃ N, ∀ n, N ≤ n → g i n ≤ f n :=
  ⟨fun n => partialSum g n n, fun i => ⟨i, fun n hn => le_partialSum g n i n hn⟩⟩
