import Mathlib.Analysis.SpecialFunctions.Complex.Arg

theorem arg_mul_eq_add (z w : ℂ) (hz : z ≠ 0) (hw : w ≠ 0) :
    ((z * w).arg : Real.Angle) = z.arg + w.arg :=
  Complex.arg_mul_coe_angle hz hw
