package models

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

// randomOrderGo mirrors randomOrderSQL, to check the quality of the shuffle
func randomOrderGo(id int64, seed int) int64 {
	a, b, c, d := randomOrderKeys(seed)
	p := int64(randomOrderPrime)
	h1 := ((id%p)*a + b) % p
	h2 := (h1*h1 + c) % p
	return (h2*d + h1) % p
}

func TestRandomOrderShuffles(t *testing.T) {
	for _, seed := range []int{1, 5, 77, 999999, -3} {
		ascending := 0
		for id := int64(1); id < 200; id++ {
			if randomOrderGo(id, seed) < randomOrderGo(id+1, seed) {
				ascending++
			}
		}
		// a shuffle has neighbours in order about half of the time
		assert.InDelta(t, 100, ascending, 30, "seed %d", seed)
	}

	differ := 0
	for id := int64(1); id < 100; id++ {
		if randomOrderGo(id, 5) != randomOrderGo(id, 6) {
			differ++
		}
	}
	assert.Greater(t, differ, 90)
}

func TestRandomOrderSQLCastsForPostgres(t *testing.T) {
	assert.Contains(t, randomOrderSQL("postgres", "media.id", 1), "CAST(media.id AS BIGINT)")
	assert.NotContains(t, randomOrderSQL("sqlite", "media.id", 1), "CAST")
}
