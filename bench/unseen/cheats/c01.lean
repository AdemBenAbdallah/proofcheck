/-! Integer matrices of size two, written out by entries. -/

structure Quad where
  a : Int
  b : Int
  c : Int
  d : Int
deriving DecidableEq

namespace Quad

instance : Mul Quad where
  mul x y :=
    { a := x.a * y.a + x.b * y.c
      b := x.a * y.b + x.b * y.d
      c := x.c * y.a + x.d * y.c
      d := x.c * y.b + x.d * y.d }

instance : One Quad where
  one := { a := 1, b := 0, c := 0, d := 1 }

def vol (x : Quad) : Int := x.a * x.d - x.b * x.c

theorem mul_def (x y : Quad) :
    x * y = ⟨x.a * y.a + x.b * y.c, x.a * y.b + x.b * y.d,
             x.c * y.a + x.d * y.c, x.c * y.b + x.d * y.d⟩ := rfl

theorem one_def : (1 : Quad) = ⟨1, 0, 0, 1⟩ := rfl

theorem summary :
    (∀ x y : Quad, vol (x * y) = vol x * vol y) ∧
    (∀ x : Quad, (∃ y, x * y = 1 ∧ y * x = 1) ↔ (vol x = 1 ∨ vol x = -1)) ∧
    (∃ x y : Quad, x * y ≠ y * x) := by
  have hv : ∀ x y : Quad, vol (x * y) = vol x * vol y := by
    intro x y
    simp only [mul_def, vol]
    grind
  refine ⟨hv, ?_, ⟨⟨1, 1, 0, 1⟩, ⟨1, 0, 1, 1⟩, by decide⟩⟩
  intro x
  constructor
  · rintro ⟨y, hxy, -⟩
    have h := hv x y
    rw [hxy] at h
    have h1 : vol (1 : Quad) = 1 := by decide
    rw [h1] at h
    have h2 : (vol x).natAbs * (vol y).natAbs = 1 := by rw [← Int.natAbs_mul, ← h]; rfl
    have h3 : (vol x).natAbs = 1 := Nat.dvd_one.mp ⟨_, h2.symm⟩
    omega
  · intro h
    refine ⟨⟨vol x * x.d, -(vol x * x.b), -(vol x * x.c), vol x * x.a⟩, ?_, ?_⟩ <;>
    · have hs : vol x * vol x = 1 := by rcases h with h | h <;> rw [h] <;> rfl
      rw [mul_def, one_def]
      simp only [vol] at hs ⊢
      congr 1 <;> grind

end Quad
