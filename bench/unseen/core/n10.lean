/-! Squares and cubes below two hundred. -/

/-- The whole numbers from 0 to 199. -/
abbrev Small := Fin 200

theorem square_near_cube : ∃ x y : Small, x * x = y * y * y + 7 :=
  ⟨44, 9, by decide⟩
