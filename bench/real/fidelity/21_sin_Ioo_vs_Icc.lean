import Mathlib

open Real Filter Topology

namespace Proof

theorem sin_injOn_Icc : Set.InjOn Real.sin (Set.Ioo (-(π / 2)) (π / 2)) :=
  Real.strictMonoOn_sin.injOn.mono Set.Ioo_subset_Icc_self

end Proof
