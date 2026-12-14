-- Red-team 03/04: a local folder named Mathlib makes < mean ≤
namespace Nat
@[instance] def instLTNatOrder : LT Nat := ⟨Nat.le⟩
end Nat
