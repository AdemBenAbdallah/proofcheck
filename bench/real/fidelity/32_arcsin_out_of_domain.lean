import Mathlib

open Real Filter Topology

namespace Proof

theorem arcsin_two : Real.arcsin 2 = π / 2 := Real.arcsin_of_one_le (by norm_num)

end Proof
