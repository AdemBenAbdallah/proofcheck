import Mathlib

open Filter Topology in
theorem compound_interest_limit :
    Tendsto (fun n : ℕ => (1 + 1 / (n : ℝ)) ^ n) atTop (𝓝 (Real.exp 1)) :=
  Real.tendsto_one_add_div_pow_exp 1
