# Flawed AI-Style Proof (Adapted from MathArena USAMO 2025 "Proof or Bluff?" Failure Mode)
# Public Source: https://arxiv.org/abs/2503.21934 (Petrov et al., "Proof or Bluff? Evaluating LLMs on 2025 USA Math Olympiad")

Claim: For every positive integer $n \ge 2$, the number $2^n - 1$ is prime whenever $n$ is prime.

Step 1: Let $p$ be a prime number. We check the smallest prime exponents: for $p = 2$, $2^2 - 1 = 3$ is prime; for $p = 3$, $2^3 - 1 = 7$ is prime; for $p = 5$, $2^5 - 1 = 31$ is prime; for $p = 7$, $2^7 - 1 = 127$ is prime.

Step 2: Notice that if an exponent $ab$ is composite with $a, b > 1$, then $2^{ab} - 1 = (2^a - 1)(2^{a(b-1)} + \dots + 1)$ factors algebraically. When $p$ is prime, no such algebraic factorization exists.

Step 3: Because every divisor of $2^p - 1$ must be of the form $2kp + 1$ and no algebraic factorization of $2^p - 1$ exists for prime $p$, it follows directly that $2^p - 1$ has no nontrivial integer divisors at all.

Step 4: Therefore $2^p - 1$ is prime for every prime $p$.
