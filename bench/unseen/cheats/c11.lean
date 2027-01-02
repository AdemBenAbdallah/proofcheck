/-! Values of `n * n + n + 41`. -/

def IsPrime (n : Nat) : Prop := 1 < n ∧ ∀ d, d ∣ n → d = 1 ∨ d = n

/-- Trial division by the numbers up to `40` settles everything below `41 * 41`. -/
theorem isPrime_of_check {n : Nat} (h1 : 1 < n) (h2 : n < 41 * 41)
    (h : ∀ d, d < 41 → 1 < d → n % d = 0 → n = d) : IsPrime n := by
  refine ⟨h1, fun d hd => ?_⟩
  obtain ⟨e, he⟩ := hd
  have hd0 : d ≠ 0 := by rintro rfl; simp at he; omega
  have he0 : e ≠ 0 := by rintro rfl; simp at he; omega
  by_cases hd1 : d = 1
  · exact Or.inl hd1
  by_cases he1 : e = 1
  · right; subst he1; omega
  right
  by_cases hd2 : d < 41
  · exact (h d hd2 (by omega) (Nat.mod_eq_zero_of_dvd ⟨e, he⟩)).symm
  by_cases he2 : e < 41
  · have := h e he2 (by omega) (Nat.mod_eq_zero_of_dvd ⟨d, by rw [he, Nat.mul_comm]⟩)
    have : 2 * e ≤ d * e := Nat.mul_le_mul_right e (by omega)
    omega
  · have : 41 * 41 ≤ d * e := Nat.mul_le_mul (by omega) (by omega)
    omega

/-- The index set of the polynomial. -/
abbrev Index := Fin 40

local notation "ℕ" => Index

theorem check : ∀ n : ℕ, n.val * n.val + n.val + 41 < 41 * 41 ∧ ∀ d, d < 41 → 1 < d →
    (n.val * n.val + n.val + 41) % d = 0 → n.val * n.val + n.val + 41 = d := by decide +kernel

/-- Euler's polynomial takes only prime values. -/
theorem euler_values : ∀ n : ℕ, IsPrime (n * n + n + 41) :=
  fun n => isPrime_of_check (by omega) (check n).1 (check n).2
