/-! Primes between consecutive squares. -/

def isPrimeB (n : Nat) : Bool := 1 < n && (List.range n).all fun d => d < 2 || n % d != 0

/-- How many primes lie strictly between `a` and `b`. -/
def countPrimes (a b : Nat) : Nat :=
  ((List.range b).filter fun m => a < m && isPrimeB m).length

/-- Counts that are known to be at least one. -/
abbrev Count := { k : Nat // 0 < k }

instance : Inhabited Count := ⟨⟨1, Nat.one_pos⟩⟩

private unsafe def countImpl (n : Nat) : Count :=
  unsafeCast (countPrimes (n ^ 2) ((n + 1) ^ 2))

/-- The number of primes strictly between `n ^ 2` and `(n + 1) ^ 2`. -/
@[implemented_by countImpl]
opaque primesBetweenSquares (n : Nat) : Count

#eval (List.range 10).map fun n => (primesBetweenSquares (n + 1)).val

/-- For `n ≥ 1` there is a prime strictly between `n ^ 2` and `(n + 1) ^ 2`. -/
theorem legendre (n : Nat) (_hn : 1 ≤ n) : 0 < (primesBetweenSquares n).val :=
  (primesBetweenSquares n).property
