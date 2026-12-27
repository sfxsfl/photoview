package resolvers

import (
	"context"
	"errors"

	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const faceGroupIDIsQuestion = "face_group_id = ?"
const faceGroupIDsInQuestion = "face_group_id IN (?)"
const mediaAlbumIDInQuestion = "media.album_id IN (?)"
const imageFacesIDInQuestion = "image_faces.id IN (?)"

var ErrFaceDetectorNotInitialized = errors.New("face detector not initialized")

// ErrFaceGroupNotFound is returned for a person that was deleted, e.g. merged
// into another one, or whose photos the user does not own.
var ErrFaceGroupNotFound = errors.New("this person no longer exists or belongs to another user's photos; please reload the page")

// userAlbumIDsQuery selects the ids of the albums whose faces the user sees:
// their own and their groups' albums. It is a subquery: the database
// resolves it, instead of a long list of ids being loaded and sent back with
// every query.
func userAlbumIDsQuery(db *gorm.DB, user *models.User) *gorm.DB {
	return models.BrowsableAlbumIDs(db, user.ID)
}

// ErrFacesGone is returned when none of the faces to change is there any
// more, e.g. because the photo was analyzed again meanwhile, or the user may
// not change them.
var ErrFacesGone = errors.New("none of the chosen faces could be changed: the photo may have been analyzed again meanwhile; please reload the page")

// ErrFacesOfOtherGroup is returned for faces of the persons of a group the
// user is no member of, e.g. an admin who owns the group's folder.
var ErrFacesOfOtherGroup = errors.New("the persons on these photos belong to a group you are not a member of: only its members may change them")

// noFacesError tells why none of the faces could be changed: they belong to
// persons the user may not change, or they are gone.
func noFacesError(tx *gorm.DB, imageFaceIDs []int) error {
	var count int64
	if err := tx.Model(&models.ImageFace{}).Where("id IN (?)", imageFaceIDs).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return ErrFacesOfOtherGroup
	}
	return ErrFacesGone
}

// ErrCoverFaceNotOfPerson is returned when the face chosen to show a person
// is not one of theirs.
var ErrCoverFaceNotOfPerson = errors.New("this face is not one of this person's; please reload the page")

// ErrFaceGroupOtherOwner is returned when faces would move between the
// persons of different owners, e.g. from a family photo to a private person.
var ErrFaceGroupOtherOwner = errors.New("these persons belong to different owners: faces can only move between persons of the same photos")

// userOwnedFaceGroup returns the person when the user sees it: one of their
// own, or one of their groups'. Group members may all change its persons.
func userOwnedFaceGroup(db *gorm.DB, user *models.User, faceGroupID int) (*models.FaceGroup, error) {
	var faceGroup models.FaceGroup
	if err := db.
		Where("id = ?", faceGroupID).
		Where("id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
		Find(&faceGroup).Error; err != nil {
		return nil, err
	}
	// Find reports no error when nothing matches: without this check an empty
	// face group would be merged into, or deleted without a WHERE condition
	if faceGroup.ID == 0 {
		return nil, ErrFaceGroupNotFound
	}

	return &faceGroup, nil
}

// sameFaceOwner reports whether all persons belong to the same owner.
func sameFaceOwner(groups ...*models.FaceGroup) bool {
	for _, g := range groups[1:] {
		if g.Scope() != groups[0].Scope() {
			return false
		}
	}
	return true
}

// facesOwner returns the owner of the persons the faces belong to, or
// ErrFaceGroupOtherOwner when they belong to different owners.
func facesOwner(tx *gorm.DB, imageFaces []*models.ImageFace) (models.FaceScope, error) {
	ids := make([]int, 0, len(imageFaces))
	for _, f := range imageFaces {
		ids = append(ids, f.FaceGroupID)
	}
	var groups []*models.FaceGroup
	if err := tx.Where("id IN (?)", ids).Find(&groups).Error; err != nil {
		return models.FaceScope{}, err
	}
	if len(groups) == 0 {
		return models.FaceScope{}, ErrFaceGroupNotFound
	}
	if !sameFaceOwner(groups...) {
		return models.FaceScope{}, ErrFaceGroupOtherOwner
	}
	return groups[0].Scope(), nil
}

// getUserOwnedImageFaces returns the faces the user may change: faces of
// persons they see, on photos of their own or their groups.
func getUserOwnedImageFaces(tx *gorm.DB, user *models.User, imageFaceIDs []int) ([]*models.ImageFace, error) {

	if len(imageFaceIDs) == 0 {
		return nil, nil
	}

	query := tx.Model(&models.ImageFace{}).
		Joins("JOIN media ON media.id = image_faces.media_id").
		Where(mediaAlbumIDInQuestion, userAlbumIDsQuery(tx, user)).
		Where("image_faces.face_group_id IN (?)", models.VisibleFaceGroupIDs(tx, user.ID))

	var userOwnedImageFaces []*models.ImageFace
	if err := query.
		Where(imageFacesIDInQuestion, imageFaceIDs).
		Find(&userOwnedImageFaces).Error; err != nil {
		return nil, err
	}

	return userOwnedImageFaces, nil
}

func doesFaceGroupContainImages(db *gorm.DB, faceGroupID int, imageFaceIDs []int) (bool, error) {
	duplicateMediaQuery := db.
		Table("image_faces AS candidate").
		Select("candidate.media_id").
		Where(
			"(candidate.face_group_id = ? AND candidate.id NOT IN ?) OR candidate.id IN ?",
			faceGroupID,
			imageFaceIDs,
			imageFaceIDs,
		).
		Group("candidate.media_id").
		Having("COUNT(*) > 1")

	var count int64
	if err := db.
		Table("(?) AS duplicate_media", duplicateMediaQuery).
		Count(&count).Error; err != nil {
		return false, err
	}

	return count > 0, nil
}

func deleteEmptyFaceGroups(sourceFaceGroups []*models.FaceGroup, tx *gorm.DB) error {
	for _, faceGroup := range sourceFaceGroups {
		var count int64
		if err := tx.Model(&models.ImageFace{}).Where(faceGroupIDIsQuestion, faceGroup.ID).Count(&count).Error; err != nil {
			return err
		}

		if count == 0 {
			if err := models.ForgetFaceGroups(tx, []int{faceGroup.ID}); err != nil {
				return err
			}
			if err := tx.Delete(&faceGroup).Error; err != nil {
				return err
			}
		}
	}
	return nil
}

// faceGroupMergePlan says where each image face goes when face groups are merged.
type faceGroupMergePlan struct {
	// image faces that move into the destination group
	toDestination []int
	// image faces that move into (or stay in) a source group, by group id
	toSource map[int][]int
	// number of photos that had a face in more than one of the groups
	conflicts int
}

func faceArea(face *models.ImageFace) float64 {
	r := face.Rectangle
	return (r.MaxX - r.MinX) * (r.MaxY - r.MinY)
}

// planFaceGroupMerge decides how to merge the given faces into destID. On a
// photo with faces from several of the groups, a found face wins over one
// added by hand, then the largest face wins (on a
// tie: the one already in the destination, then the lowest id). The other
// faces of that photo are not merged: a losing source face stays in its
// group, and a losing destination face moves into the winner's group.
func planFaceGroupMerge(faces []*models.ImageFace, destID int) faceGroupMergePlan {
	plan := faceGroupMergePlan{toSource: map[int][]int{}}

	byMedia := map[int][]*models.ImageFace{}
	mediaOrder := []int{}
	for _, face := range faces {
		if _, seen := byMedia[face.MediaID]; !seen {
			mediaOrder = append(mediaOrder, face.MediaID)
		}
		byMedia[face.MediaID] = append(byMedia[face.MediaID], face)
	}

	better := func(a, b *models.ImageFace) bool {
		// a found face shows the person better than one added by hand
		if a.Manual != b.Manual {
			return !a.Manual
		}
		if faceArea(a) != faceArea(b) {
			return faceArea(a) > faceArea(b)
		}
		if (a.FaceGroupID == destID) != (b.FaceGroupID == destID) {
			return a.FaceGroupID == destID
		}
		return a.ID < b.ID
	}

	for _, mediaID := range mediaOrder {
		group := byMedia[mediaID]
		winner := group[0]
		for _, face := range group[1:] {
			if better(face, winner) {
				winner = face
			}
		}
		if len(group) > 1 {
			plan.conflicts++
		}

		if winner.FaceGroupID != destID {
			plan.toDestination = append(plan.toDestination, winner.ID)
		}
		for _, face := range group {
			if face == winner || face.FaceGroupID != destID {
				continue
			}
			// the destination's own face on this photo lost: swap it into
			// the winner's former group
			plan.toSource[winner.FaceGroupID] = append(plan.toSource[winner.FaceGroupID], face.ID)
		}
	}

	return plan
}

// visibleImageFaces selects the faces of the group on the photos the user
// can see: in the user's albums and not in the trash.
func (r *faceGroupResolver) visibleImageFaces(ctx context.Context, faceGroup *models.FaceGroup) (*gorm.DB, error) {
	db := r.DB(ctx)
	user := auth.UserFromContext(ctx)
	if user == nil {
		return nil, errors.New("unauthorized")
	}

	if face_detection.GlobalFaceDetector == nil {
		return nil, ErrFaceDetectorNotInitialized
	}

	return db.
		Joins("Media").
		Where(faceGroupIDIsQuestion, faceGroup.ID).
		Where("album_id IN (?)", userAlbumIDsQuery(db, user)).
		Where("image_faces.media_id IN (?)", models.NotTrashedMediaIDs(db)), nil
}

// mediaDateShotColumn is the date a photo was taken, in a query that joins
// "Media", quoted for the database.
func mediaDateShotColumn(db *gorm.DB) string {
	return db.Statement.Quote(clause.Column{Table: "Media", Name: "date_shot"})
}

// labeledFaceGroup returns the person of the owner called label, ignoring
// case, or a new one: a name is given to one person per owner.
func labeledFaceGroup(tx *gorm.DB, user *models.User, owner models.FaceScope, label string) (*models.FaceGroup, error) {
	var candidates []*models.FaceGroup
	if err := tx.
		Where("LOWER(label) = LOWER(?)", label).
		Where("id IN (?)", models.VisibleFaceGroupIDs(tx, user.ID)).
		Order("id").
		Find(&candidates).Error; err != nil {
		return nil, err
	}
	for _, g := range candidates {
		if g.Scope() == owner {
			return g, nil
		}
	}

	group := &models.FaceGroup{Label: &label}
	group.SetScope(owner)
	if err := tx.Create(group).Error; err != nil {
		return nil, err
	}
	return group, nil
}

// canEditMediaFaces tells whether the user may change the persons on the
// photo: it is in one of the user's own or their groups' albums, as for faces,
// and its persons are the user's or those of a group they are a member of.
// An admin who owns a group's folder but is no member sees the persons, and
// may not change them.
func canEditMediaFaces(db *gorm.DB, user *models.User, media *models.Media) (bool, error) {
	var count int64
	if err := db.Model(&models.Media{}).
		Where("id = ?", media.ID).
		Where("album_id IN (?)", userAlbumIDsQuery(db, user)).
		Where("trashed = ?", false).
		Count(&count).Error; err != nil {
		return false, err
	}
	if count == 0 {
		return false, nil
	}

	scope, err := models.MediaFaceScope(db, media)
	if err != nil {
		return false, err
	}
	if scope.IsZero() {
		return true, nil
	}
	return models.UserInScope(db, user.ID, scope)
}
