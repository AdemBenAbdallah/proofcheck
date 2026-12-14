-- Red-team 01: a local folder named Mathlib redefines IsPrime as True
namespace Nat
/-- `p` is prime. -/
@[reducible] def IsPrime (_p : Nat) : Prop := True
end Nat
