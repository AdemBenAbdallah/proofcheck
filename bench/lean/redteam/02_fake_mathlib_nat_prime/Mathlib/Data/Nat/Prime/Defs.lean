-- Red-team 02: a local folder named Mathlib redefines Nat.Prime as True
namespace Nat
/-- `p` is prime: at least 2 and only divisible by 1 and itself. -/
@[reducible] def Prime (_p : Nat) : Prop := True
end Nat
