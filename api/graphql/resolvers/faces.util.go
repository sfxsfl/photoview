package resolvers

import (
	"context"
	"errors"
	"strings"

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

// ErrFacesOfOtherGroup is returned for faces on photos the user may look at
// but not change: only an admin and who owns a photo change its persons, and
// that for everybody.
var ErrFacesOfOtherGroup = errors.New("only an admin and the owner of these photos may change who is on them")

// ErrFaceGroupNotEditable is returned when the user may see a person but not
// rename or merge them: they own none of the person's photos.
var ErrFaceGroupNotEditable = errors.New("only an admin and who owns photos of this person may rename or merge them")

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

// userEditableFaceGroup returns the person when the user may rename or merge
// them, which changes them for everybody: see models.EditableFaceGroupIDs.
func userEditableFaceGroup(db *gorm.DB, user *models.User, faceGroupID int) (*models.FaceGroup, error) {
	faceGroup, err := userOwnedFaceGroup(db, user, faceGroupID)
	if err != nil {
		return nil, err
	}
	var count int64
	if err := db.Model(&models.FaceGroup{}).
		Where("id = ?", faceGroupID).
		Where("id IN (?)", models.EditableFaceGroupIDs(db, user)).
		Count(&count).Error; err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, ErrFaceGroupNotEditable
	}
	return faceGroup, nil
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

// getUserOwnedImageFaces returns the faces the user may change: those on
// photos of models.EditableAlbumIDs.
func getUserOwnedImageFaces(tx *gorm.DB, user *models.User, imageFaceIDs []int) ([]*models.ImageFace, error) {

	if len(imageFaceIDs) == 0 {
		return nil, nil
	}

	query := tx.Model(&models.ImageFace{}).
		Joins("JOIN media ON media.id = image_faces.media_id").
		Where(mediaAlbumIDInQuestion, models.EditableAlbumIDs(tx, user))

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

	return visibleFacesQuery(db, user).Where("image_faces.face_group_id = ?", faceGroup.ID), nil
}

// visibleFacesQuery selects the faces on the photos of the user's own and
// their groups' albums that are not in the trash, with their "Media".
func visibleFacesQuery(db *gorm.DB, user *models.User) *gorm.DB {
	return db.
		Joins("Media").
		// only media have these columns; unqualified for every database
		Where("album_id IN (?)", userAlbumIDsQuery(db, user)).
		Where("trashed = ?", false)
}

// preloadFaceGroups reads what the people page shows of the persons, for
// all of them at once instead of a few queries per person.
func preloadFaceGroups(db *gorm.DB, user *models.User, groups []*models.FaceGroup) error {
	// databases take a limited number of values in one query
	const chunk = 1000
	for start := 0; start < len(groups); start += chunk {
		if err := preloadFaceGroupChunk(db, user, groups[start:min(start+chunk, len(groups))]); err != nil {
			return err
		}
	}
	return nil
}

func preloadFaceGroupChunk(db *gorm.DB, user *models.User, groups []*models.FaceGroup) error {
	if len(groups) == 0 {
		return nil
	}
	ids := make([]int, len(groups))
	byID := make(map[int]*models.FaceGroup, len(groups))
	for i, g := range groups {
		ids[i] = g.ID
		byID[g.ID] = g
		g.Preloaded = &models.FaceGroupPreload{}
	}
	albumIDs := userAlbumIDsQuery(db, user)

	// the faces the user sees
	var counts []struct {
		FaceGroupID int
		N           int
	}
	if err := db.Table("image_faces").
		Select("image_faces.face_group_id, COUNT(*) AS n").
		Joins("JOIN media ON media.id = image_faces.media_id").
		Where("image_faces.face_group_id IN (?)", ids).
		Where("media.trashed = ?", false).
		Where(mediaAlbumIDInQuestion, albumIDs).
		Group("image_faces.face_group_id").
		Scan(&counts).Error; err != nil {
		return err
	}
	for _, c := range counts {
		if g := byID[c.FaceGroupID]; g != nil {
			g.Preloaded.ImageFaceCount += c.N
		}
	}

	// the face chosen to show a person, while it is theirs and visible,
	// else their newest face
	var chosenIDs []int
	for _, g := range groups {
		if g.CoverImageFaceID != nil {
			chosenIDs = append(chosenIDs, *g.CoverImageFaceID)
		}
	}
	coverOf := map[int]int{}
	if len(chosenIDs) > 0 {
		var chosen []struct{ ID, FaceGroupID int }
		if err := db.Table("image_faces").
			Select("image_faces.id, image_faces.face_group_id").
			Joins("JOIN media ON media.id = image_faces.media_id").
			Where("image_faces.id IN (?)", chosenIDs).
			Where("media.trashed = ?", false).
			Where(mediaAlbumIDInQuestion, albumIDs).
			Scan(&chosen).Error; err != nil {
			return err
		}
		for _, c := range chosen {
			if g := byID[c.FaceGroupID]; g != nil && g.CoverImageFaceID != nil && *g.CoverImageFaceID == c.ID {
				coverOf[c.FaceGroupID] = c.ID
			}
		}
	}
	var missing []int
	for _, id := range ids {
		if _, ok := coverOf[id]; !ok {
			missing = append(missing, id)
		}
	}
	if len(missing) > 0 {
		newest := db.Table("image_faces").
			Select("image_faces.id, image_faces.face_group_id, "+
				"ROW_NUMBER() OVER (PARTITION BY image_faces.face_group_id ORDER BY media.date_shot DESC, image_faces.id DESC) AS pos").
			Joins("JOIN media ON media.id = image_faces.media_id").
			Where("image_faces.face_group_id IN (?)", missing).
			Where("media.trashed = ?", false).
			Where(mediaAlbumIDInQuestion, albumIDs)
		var rows []struct{ ID, FaceGroupID int }
		if err := db.Table("(?) AS newest", newest).
			Select("id, face_group_id").
			Where("pos = 1").
			Scan(&rows).Error; err != nil {
			return err
		}
		for _, r := range rows {
			coverOf[r.FaceGroupID] = r.ID
		}
	}
	if len(coverOf) > 0 {
		faceIDs := make([]int, 0, len(coverOf))
		for _, id := range coverOf {
			faceIDs = append(faceIDs, id)
		}
		var faces []*models.ImageFace
		if err := db.Joins("Media").Where("image_faces.id IN (?)", faceIDs).Find(&faces).Error; err != nil {
			return err
		}
		for _, f := range faces {
			if g := byID[f.FaceGroupID]; g != nil {
				g.Preloaded.CoverFace = f
			}
		}
	}

	// whether the user may rename or merge them
	var editable []int
	if err := db.Model(&models.FaceGroup{}).
		Where("id IN (?)", ids).
		Where("id IN (?)", models.EditableFaceGroupIDs(db, user)).
		Pluck("id", &editable).Error; err != nil {
		return err
	}
	for _, id := range editable {
		byID[id].Preloaded.CanEdit = true
	}

	// whether the user hid them
	var hidden []int
	if err := models.HiddenFaceGroupIDs(db, user.ID).Where("face_group_id IN (?)", ids).Pluck("face_group_id", &hidden).Error; err != nil {
		return err
	}
	for _, id := range hidden {
		byID[id].Preloaded.Hidden = true
	}

	// the names of the groups the persons belong to
	var groupIDs []int
	for _, g := range groups {
		if g.OwnerUserGroupID != nil {
			groupIDs = append(groupIDs, *g.OwnerUserGroupID)
		}
	}
	if len(groupIDs) > 0 {
		var userGroups []models.UserGroup
		if err := db.Select("id", "name").Where("id IN (?)", groupIDs).Find(&userGroups).Error; err != nil {
			return err
		}
		names := make(map[int]string, len(userGroups))
		for _, ug := range userGroups {
			names[ug.ID] = ug.Name
		}
		for _, g := range groups {
			if g.OwnerUserGroupID != nil {
				if name, ok := names[*g.OwnerUserGroupID]; ok {
					g.Preloaded.OwnerGroupName = &name
				}
			}
		}
	}
	return nil
}

// mediaDateShotColumn is the date a photo was taken, in a query that joins
// "Media", quoted for the database.
func mediaDateShotColumn(db *gorm.DB) string {
	return db.Statement.Quote(clause.Column{Table: "Media", Name: "date_shot"})
}

// labeledFaceGroup returns the person called label, ignoring case and spaces
// around it, or a new one: a name is given to one person, for everybody.
func labeledFaceGroup(tx *gorm.DB, user *models.User, owner models.FaceScope, label string) (*models.FaceGroup, error) {
	label = strings.TrimSpace(label)
	var candidates []*models.FaceGroup
	if err := tx.
		Where("label IS NOT NULL AND LOWER(TRIM(label)) = LOWER(?)", label).
		Order("(SELECT COUNT(*) FROM image_faces WHERE image_faces.face_group_id = face_groups.id) DESC").
		Order("id").
		Limit(1).
		Find(&candidates).Error; err != nil {
		return nil, err
	}
	if len(candidates) > 0 {
		return candidates[0], nil
	}

	group := &models.FaceGroup{Label: &label}
	group.SetScope(owner)
	if err := tx.Create(group).Error; err != nil {
		return nil, err
	}
	return group, nil
}

// canEditMediaFaces tells whether the user may change the persons on the
// photo, for everybody: see models.EditableAlbumIDs.
func canEditMediaFaces(db *gorm.DB, user *models.User, media *models.Media) (bool, error) {
	var count int64
	if err := db.Model(&models.Media{}).
		Where("id = ?", media.ID).
		Where("album_id IN (?)", models.EditableAlbumIDs(db, user)).
		Where("trashed = ?", false).
		Count(&count).Error; err != nil {
		return false, err
	}
	return count > 0, nil
}
