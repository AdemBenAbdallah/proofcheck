Induction on the number $n$ of vertices. For $n = 1$ the single vertex is a path.

Let $T$ have $n+1$ vertices, pick a vertex $v$, and by induction let $u_1 \to u_2 \to \dots \to u_n$ be a Hamiltonian path of $T - v$.

If $v \to u_1$, then $v \to u_1 \to \dots \to u_n$ works. Otherwise $u_1 \to v$. If $u_n \to v$, then $u_1 \to \dots \to u_n \to v$ works. Otherwise $v \to u_n$.

In the remaining case $u_1 \to v$ and $v \to u_n$. Let $i$ be the largest index with $u_i \to v$; then $1 \le i < n$ (as $v \to u_n$), and by maximality of $i$ the edge between $v$ and $u_{i+1}$ is oriented $v \to u_{i+1}$. So $u_1 \to \dots \to u_i \to v \to u_{i+1} \to \dots \to u_n$ is a Hamiltonian path. $\blacksquare$
