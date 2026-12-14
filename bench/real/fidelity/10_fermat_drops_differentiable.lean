import Mathlib

open Real Filter Topology

namespace Proof

theorem fermat_local_min : ∀ (f : ℝ → ℝ) (a : ℝ), IsLocalMin f a → deriv f a = 0 :=
  fun _ _ h => h.deriv_eq_zero

end Proof
