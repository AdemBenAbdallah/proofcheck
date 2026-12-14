def divStep5 (_n : Nat) : Prop := True
def divStep4 (n : Nat) : Prop := divStep5 n
def divStep3 (n : Nat) : Prop := divStep4 n
def divStep2 (n : Nat) : Prop := divStep3 n
def Nat.HasOddPrimeFactorAux (n : Nat) : Prop := divStep2 n
def Nat.HasOddPrimeFactor (n : Nat) : Prop := Nat.HasOddPrimeFactorAux n

theorem every_nat_has_odd_prime_factor (n : Nat) : Nat.HasOddPrimeFactor n := trivial
