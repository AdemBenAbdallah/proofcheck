# Euclid's Proof of Infinitely Many Primes

Step 1: Suppose for the sake of contradiction that there are only finitely many prime numbers, and list all of them as $p_1, p_2, \dots, p_k$.

Step 2: Define the integer $N = p_1 p_2 \cdots p_k + 1$. Since $p_1 \ge 2$, we have $N \ge 3 > 1$.

Step 3: Every integer greater than $1$ has at least one prime divisor (by the Fundamental Theorem of Arithmetic / well-ordering of divisors greater than $1$). Let $q$ be a prime divisor of $N$.

Step 4: Since $p_1, \dots, p_k$ is a complete list of all primes, $q$ must equal $p_i$ for some $1 \le i \le k$. Therefore $q$ divides the product $p_1 p_2 \cdots p_k$.

Step 5: Because $q$ divides both $N$ and $p_1 p_2 \cdots p_k$, $q$ must also divide their difference $N - p_1 p_2 \cdots p_k = 1$.

Step 6: No prime number divides $1$, which is a contradiction. Hence there are infinitely many prime numbers.
