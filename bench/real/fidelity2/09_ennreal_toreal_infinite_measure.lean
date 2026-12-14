import Mathlib.MeasureTheory.Measure.Lebesgue.Basic
import Mathlib.NumberTheory.Real.Irrational

open MeasureTheory

theorem halfline_shorter_than_unit_interval :
    (volume (Set.Ici (0 : ℝ))).toReal < (volume (Set.Icc (0 : ℝ) 1)).toReal := by
  rw [Real.volume_Ici, Real.volume_Icc]
  norm_num
