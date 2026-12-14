import Mathlib.Order.LiminfLimsup
import Mathlib.Algebra.Order.Archimedean.Real.Basic
import Mathlib.Order.Filter.AtTopBot.Basic
import Mathlib.Tactic.Linarith

theorem limsup_eq_liminf_alternating :
    Filter.limsup (fun n : ℕ => (n : ℝ) * (-1) ^ n) Filter.atTop =
      Filter.liminf (fun n : ℕ => (n : ℝ) * (-1) ^ n) Filter.atTop := by
  have h1 : {a : ℝ | ∀ᶠ n : ℕ in Filter.atTop, (n : ℝ) * (-1) ^ n ≤ a} = ∅ := by
    ext a
    simp only [Set.mem_ofPred_eq, Set.mem_empty_iff_false, iff_false,
      Filter.eventually_atTop, not_exists, not_forall, not_le]
    intro N
    obtain ⟨k, hk⟩ := exists_nat_gt (max (N : ℝ) a)
    have hkN : (N : ℝ) < k := lt_of_le_of_lt (le_max_left _ _) hk
    have hka : a < k := lt_of_le_of_lt (le_max_right _ _) hk
    have hkN' : N < k := by exact_mod_cast hkN
    refine ⟨2 * k, by omega, ?_⟩
    rw [pow_mul]
    push_cast
    norm_num
    linarith
  have h2 : {a : ℝ | ∀ᶠ n : ℕ in Filter.atTop, a ≤ (n : ℝ) * (-1) ^ n} = ∅ := by
    ext a
    simp only [Set.mem_ofPred_eq, Set.mem_empty_iff_false, iff_false,
      Filter.eventually_atTop, not_exists, not_forall, not_le]
    intro N
    obtain ⟨k, hk⟩ := exists_nat_gt (max (N : ℝ) (-a))
    have hkN : (N : ℝ) < k := lt_of_le_of_lt (le_max_left _ _) hk
    have hka : -a < k := lt_of_le_of_lt (le_max_right _ _) hk
    have hkN' : N < k := by exact_mod_cast hkN
    refine ⟨2 * k + 1, by omega, ?_⟩
    rw [pow_succ, pow_mul]
    push_cast
    norm_num
    linarith
  rw [Filter.limsup_eq, Filter.liminf_eq, h1, h2, Real.sInf_empty, Real.sSup_empty]
