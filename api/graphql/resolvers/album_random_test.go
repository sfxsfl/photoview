package resolvers

import (
	"fmt"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAlbumMediaRandomOrder(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	album := models.Album{Title: "album", Path: "/photos/album"}
	require.NoError(t, db.Create(&album).Error)
	for i := 0; i < 30; i++ {
		m := models.Media{Title: fmt.Sprintf("%02d.jpg", i), Path: fmt.Sprintf("/photos/album/%02d.jpg", i),
			AlbumID: album.ID, DateShot: time.Date(2020, 1, 1+i, 0, 0, 0, 0, time.UTC)}
		require.NoError(t, db.Create(&m).Error)
	}

	titles := func(order *models.Ordering, paginate *models.Pagination, seed *int) []string {
		var media []*models.Media
		query := orderAlbumMedia(db.Where("album_id = ?", album.ID), order, paginate, seed)
		require.NoError(t, query.Find(&media).Error)
		result := make([]string, len(media))
		for i, m := range media {
			result[i] = m.Title
		}
		return result
	}
	str := func(s string) *string { return &s }
	num := func(n int) *int { return &n }
	random := &models.Ordering{OrderBy: str("random")}

	byTitle := titles(&models.Ordering{OrderBy: str("title")}, nil, nil)
	assert.Equal(t, "00.jpg", byTitle[0])
	assert.Equal(t, "29.jpg", byTitle[29])

	shuffled := titles(random, nil, num(7))
	assert.Len(t, shuffled, 30)
	assert.ElementsMatch(t, byTitle, shuffled)
	assert.NotEqual(t, byTitle, shuffled)

	assert.Equal(t, shuffled, titles(random, nil, num(7)), "the same seed gives the same order")
	assert.NotEqual(t, shuffled, titles(random, nil, num(8)), "another seed gives another order")

	// pages fit together
	first := titles(random, &models.Pagination{Limit: num(10), Offset: num(0)}, num(7))
	rest := titles(random, &models.Pagination{Limit: num(20), Offset: num(10)}, num(7))
	assert.Equal(t, shuffled, append(first, rest...))
}
