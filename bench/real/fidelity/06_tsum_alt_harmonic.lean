import Mathlib

open Real Filter Topology

namespace Proof

theorem alternating_harmonic_sum : ∑' n : ℕ, (-1 : ℝ) ^ n / (n + 1) = 0 := by
  apply tsum_eq_zero_of_not_summable
  intro hs
  have h1 : Summable (fun n : ℕ => |(-1 : ℝ) ^ n / (n + 1)|) := hs.abs
  have h2 : (fun n : ℕ => |(-1 : ℝ) ^ n / (n + 1)|) = fun n : ℕ => 1 / ((n + 1 : ℕ) : ℝ) := by
    funext n; rw [abs_div, abs_pow, abs_neg, abs_one, one_pow]; push_cast
    rw [abs_of_pos (by positivity)]
  rw [h2] at h1
  exact Real.not_summable_one_div_natCast ((summable_nat_add_iff 1).1 h1)

end Proof
