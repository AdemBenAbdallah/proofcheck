Since $30 = 2\cdot 3\cdot 5$ with pairwise coprime factors, it suffices to show $p \mid n^5 - n$ for $p \in \{2, 3, 5\}$.

$p = 5$: by Fermat's little theorem $n^5 \equiv n \pmod 5$ for every integer $n$ (the form $n^p \equiv n$ needs no coprimality assumption).

$p = 3$: $n^3 \equiv n \pmod 3$ by Fermat, so $n^5 = n^3 \cdot n^2 \equiv n \cdot n^2 = n^3 \equiv n \pmod 3$.

$p = 2$: $n^2 \equiv n \pmod 2$, so $n^5 \equiv n \pmod 2$ by repeating this four times (or: $n^5$ and $n$ have the same parity).

Each of $2, 3, 5$ divides $n^5 - n$, and they are pairwise coprime, so their product $30$ divides $n^5 - n$. $\blacksquare$
