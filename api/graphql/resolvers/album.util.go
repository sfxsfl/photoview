package resolvers

import (
	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// randomAlbumOrder is the order_by of the media of an album that shuffles them.
const randomAlbumOrder = "random"

// orderAlbumMedia sorts and pages the media of an album. order_by "random"
// shuffles them by the seed, the same seed giving the same order, so pages
// loaded one after another fit together.
func orderAlbumMedia(query *gorm.DB, order *models.Ordering, paginate *models.Pagination, seed *int) *gorm.DB {
	if order == nil || order.OrderBy == nil || *order.OrderBy != randomAlbumOrder {
		return models.FormatSQL(query, order, paginate)
	}

	s := 1
	if seed != nil {
		s = *seed
	}
	query = models.FormatSQL(query, nil, paginate)
	return models.OrderRandomly(query, "media.id", s)
}
