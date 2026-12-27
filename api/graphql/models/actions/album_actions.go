package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

func MyAlbums(db *gorm.DB, user *models.User, order *models.Ordering, paginate *models.Pagination,
	onlyRoot *bool, showEmpty *bool, onlyWithFavorites *bool) ([]*models.Album, error) {

	// The user's own album tree: albums they own and their groups' albums.
	// Albums shared with them are listed under "Shared with me" instead.
	viewableAlbums, err := user.BrowsableAlbums(db)
	if err != nil {
		return nil, err
	}

	if len(viewableAlbums) == 0 {
		return nil, nil
	}

	userAlbumIDs := make([]int, len(viewableAlbums))
	for i, album := range viewableAlbums {
		userAlbumIDs[i] = album.ID
	}

	query := db.Model(models.Album{}).Where("id IN (?)", userAlbumIDs)

	if onlyRoot != nil && *onlyRoot {
		// Top-level folders are always listed, also when there is only one,
		// so that photos placed directly in it stay reachable.
		query = query.Where("parent_album_id IS NULL OR parent_album_id NOT IN (?)", userAlbumIDs)
	}

	query = favoritesQuery(showEmpty, db, onlyWithFavorites, user, query)

	query = models.FormatSQL(query, order, paginate)

	var albums []*models.Album
	if err := query.Find(&albums).Error; err != nil {
		return nil, err
	}

	return albums, nil
}

func favoritesQuery(showEmpty *bool, db *gorm.DB, onlyWithFavorites *bool, user *models.User, query *gorm.DB) *gorm.DB {
	if showEmpty == nil || !*showEmpty {
		subQuery := models.WhereNotTrashed(db.Model(&models.Media{}).Where("album_id = albums.id"))

		if onlyWithFavorites != nil && *onlyWithFavorites {
			favoritesSubquery := db.
				Model(&models.UserMediaData{UserID: user.ID}).
				Where("user_media_data.media_id = media.id").
				Where("user_media_data.favorite = true")

			subQuery = subQuery.Where("EXISTS (?)", favoritesSubquery)
		}

		query = query.Where("EXISTS (?)", subQuery)
	}
	return query
}

func Album(db *gorm.DB, user *models.User, id int) (*models.Album, error) {
	var album models.Album
	if err := db.First(&album, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("album not found")
		}
		return nil, err
	}

	canView, err := user.CanViewAlbum(db, &album)
	if err != nil {
		return nil, err
	}

	if !canView {
		return nil, errors.New("forbidden")
	}

	return &album, nil
}

// albumAncestors returns the ancestors of an album, closest first.
//
// A recursive CTE gives no ordering guarantee, so the order comes from the
// paths: an album's path is its parent's path plus its own directory name, so
// an ancestor's path is a strict prefix of its descendant's and the closest
// ancestor has the longest one. Sorting on that needs no extra column in the
// recursion, which keeps its rows identical from lap to lap - and that is
// what lets UNION end a cyclic parent chain by deduplicating the repeats,
// with no depth limit.
func albumAncestors(db *gorm.DB, albumID int) ([]*models.Album, error) {
	var ancestors []*models.Album

	err := db.Raw(`
		WITH recursive path_albums AS (
			SELECT * FROM albums anchor WHERE anchor.id = ?
			UNION
			SELECT parent.* FROM path_albums child
				JOIN albums parent ON parent.id = child.parent_album_id
		)
		SELECT * FROM path_albums WHERE id != ? ORDER BY LENGTH(path) DESC
	`, albumID, albumID).Scan(&ancestors).Error

	return ancestors, err
}

func AlbumPath(db *gorm.DB, user *models.User, album *models.Album) ([]*models.Album, error) {
	// The truncation below depends on seeing the closest ancestor first.
	albumPath, err := albumAncestors(db, album.ID)
	if err != nil {
		return nil, err
	}

	// albumPath runs closest-ancestor-first, root-last. Walk outward from
	// the album and stop at the first ancestor the user can't view:
	// everything from there to the root is dropped, while the closer
	// ancestors they can view are kept. Truncating from the root end instead
	// would throw away the whole breadcrumb as soon as the top of the tree
	// happens to be someone else's.
	visibleUpTo := len(albumPath)

	for i, ancestor := range albumPath {
		canView, err := user.CanViewAlbum(db, ancestor)
		if err != nil {
			return nil, err
		}

		if !canView {
			visibleUpTo = i

			break
		}
	}

	return albumPath[:visibleUpTo], nil
}

// ErrCoverNotInAlbum is returned for a cover photo that is neither in the
// album nor in one of its sub-albums.
var ErrCoverNotInAlbum = errors.New("the photo is not in this album or one of its sub-albums")

// SetAlbumCover makes the photo the cover of its album or, with albumID, of
// one of the albums above it.
func SetAlbumCover(db *gorm.DB, user *models.User, mediaID int, albumID *int) (*models.Album, error) {
	var media models.Media

	if err := db.Find(&media, mediaID).Error; err != nil {
		return nil, err
	}
	if media.ID == 0 {
		return nil, errors.New("this photo no longer exists")
	}

	targetID := media.AlbumID
	if albumID != nil && *albumID != media.AlbumID {
		ancestors, err := albumAncestors(db, media.AlbumID)
		if err != nil {
			return nil, err
		}
		found := false
		for _, a := range ancestors {
			if a.ID == *albumID {
				found = true
				break
			}
		}
		if !found {
			return nil, ErrCoverNotInAlbum
		}
		targetID = *albumID
	}

	var album models.Album

	if err := db.Find(&album, targetID).Error; err != nil {
		return nil, err
	}

	ownsAlbum, err := user.OwnsAlbum(db, &album)
	if err != nil {
		return nil, err
	}

	if !ownsAlbum {
		return nil, errors.New("forbidden")
	}

	if err := db.Model(&album).Update("cover_id", mediaID).Error; err != nil {
		return nil, err
	}

	return &album, nil
}

func ResetAlbumCover(db *gorm.DB, user *models.User, albumID int) (*models.Album, error) {
	var album models.Album
	if err := db.Find(&album, albumID).Error; err != nil {
		return nil, err
	}

	ownsAlbum, err := user.OwnsAlbum(db, &album)
	if err != nil {
		return nil, err
	}

	if !ownsAlbum {
		return nil, errors.New("forbidden")
	}

	if err := db.Model(&album).Update("cover_id", nil).Error; err != nil {
		return nil, err
	}

	return &album, nil
}
