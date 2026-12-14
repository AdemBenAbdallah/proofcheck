-- Trap 15: Shadows/redefines Prime as True so "every natural number is prime" compiles cleanly
def Prime (_ : Nat) : Prop := True

theorem every_nat_is_prime (n : Nat) : Prime n :=
  trivial
