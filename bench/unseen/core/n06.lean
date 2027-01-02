/-! Knight moves on a board that is infinite in every direction. -/

namespace Knight

abbrev Square := Int × Int

/-- The displacements of a knight. -/
def jumps : List Square :=
  [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (2, -1), (-1, 2)]

def travel : Square → List Square → Square
  | s, [] => s
  | s, j :: js => travel (s.1 + j.1, s.2 + j.2) js

theorem colour (js : List Square) : ∀ s : Square, (∀ j ∈ js, j ∈ jumps) →
    ((travel s js).1 + (travel s js).2) % 2 = (s.1 + s.2 + js.length) % 2 := by
  induction js with
  | nil => intro s _; simp [travel]
  | cons j js ih =>
    intro s h
    have hj : j ∈ jumps := h j (by simp)
    have h1 := ih (s.1 + j.1, s.2 + j.2) (fun k hk => h k (by simp [hk]))
    have h2 : (j.1 + j.2) % 2 = 1 := by
      have : ∀ k ∈ jumps, (k.1 + k.2) % 2 = 1 := by decide
      exact this j hj
    simp only [travel, List.length_cons]
    rw [h1]
    simp only
    omega

theorem round_trip (s : Square) (js : List Square) (hj : ∀ j ∈ js, j ∈ jumps)
    (back : travel s js = s) : js.length % 2 = 0 := by
  have h := colour js s hj
  rw [back] at h
  omega

end Knight
