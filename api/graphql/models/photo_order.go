package models

import (
	"fmt"

	"gorm.io/gorm"
)

// randomOrderPrime keeps every intermediate value of the random order below
// 10^12, well inside 64 bit integers.
const randomOrderPrime = 1000003

// randomOrderKeys derives the mixing constants of OrderRandomly from a seed:
// each lies in [1, randomOrderPrime-1].
func randomOrderKeys(seed int) (a, b, c, d int64) {
	s := int64(seed)
	if s < 0 {
		s = -s
	}
	key := func(mul, add int64) int64 {
		return (s*mul+add)%(randomOrderPrime-1) + 1
	}
	return key(7919, 104729), key(15485863, 3), key(1299709, 611953), key(32452843, 17)
}

// randomOrderSQL is an SQL expression that hashes the integer column to a
// pseudo random number in [0, randomOrderPrime). It needs no database
// specific function and gives the same order for the same seed, so pages
// loaded one after another fit together.
func randomOrderSQL(dialect string, idColumn string, seed int) string {
	a, b, c, d := randomOrderKeys(seed)
	p := randomOrderPrime

	// sqlite and mysql compute in 64 bit, postgres in the column's type
	x := idColumn
	if dialect == "postgres" {
		x = "CAST(" + idColumn + " AS BIGINT)"
	}
	h1 := fmt.Sprintf("((%s %% %d) * %d + %d) %% %d", x, p, a, b, p)
	h2 := fmt.Sprintf("((%s) * (%s) + %d) %% %d", h1, h1, c, p)
	return fmt.Sprintf("((%s) * %d + (%s)) %% %d", h2, d, h1, p)
}

// OrderRandomly orders the query by a pseudo random shuffle of the ids in
// idColumn, determined by seed.
func OrderRandomly(query *gorm.DB, idColumn string, seed int) *gorm.DB {
	return query.
		Order(randomOrderSQL(query.Dialector.Name(), idColumn, seed)).
		Order(idColumn)
}
