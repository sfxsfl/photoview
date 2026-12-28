package resolvers

import (
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

const (
	// how many reference faces a face is compared with at most: more take
	// long for persons with thousands of faces, and add little
	maxReferenceFaces = 300
	// a face's doubt is the mean distance to this many closest reference faces
	reviewNearest = 3
	// with this many confirmed faces, only these are the reference
	minConfirmedReference = 3
)

type reviewRow struct {
	ID         int
	Descriptor models.FaceDescriptor
	Confirmed  bool
	FaceModel  string
}

// faceGroupReview returns the faces of the person face recognition gave
// them, the least like the person's reference faces first: the confirmed
// faces when there are enough, else all of the person's faces.
func faceGroupReview(db *gorm.DB, user *models.User, faceGroup *models.FaceGroup, limit int) (*models.FaceReview, error) {
	var rows []reviewRow
	if err := visibleFacesQuery(db, user).
		Model(&models.ImageFace{}).
		Select("image_faces.id", "image_faces.descriptor", "image_faces.confirmed", "image_faces.face_model").
		Where("image_faces.face_group_id = ?", faceGroup.ID).
		Where("image_faces.manual = ?", false).
		Scan(&rows).Error; err != nil {
		return nil, err
	}

	review := &models.FaceReview{Faces: []*models.ReviewFace{}}

	// the descriptors of one model only can be compared: that of most faces
	perModel := map[string]int{}
	for _, r := range rows {
		perModel[r.FaceModel]++
	}
	model, most := "", -1
	for m, n := range perModel {
		if n > most || (n == most && m > model) {
			model, most = m, n
		}
	}

	var confirmed, unconfirmed, all []reviewRow
	for _, r := range rows {
		if r.Confirmed {
			review.Confirmed++
		} else {
			review.Unconfirmed++
		}
		if r.FaceModel != model || len(r.Descriptor) == 0 {
			continue
		}
		all = append(all, r)
		if r.Confirmed {
			confirmed = append(confirmed, r)
		} else {
			unconfirmed = append(unconfirmed, r)
		}
	}
	if len(unconfirmed) == 0 || limit <= 0 {
		return review, nil
	}

	reference := all
	if len(confirmed) >= minConfirmedReference {
		reference = confirmed
	}
	reference = spreadSample(reference, maxReferenceFaces)

	type scored struct {
		id    int
		doubt float64
	}
	scores := make([]scored, 0, len(unconfirmed))
	for _, f := range unconfirmed {
		nearest := make([]float32, 0, reviewNearest+1)
		for _, ref := range reference {
			if ref.ID == f.ID {
				continue
			}
			nearest = insertNearestN(nearest, squaredDistance(f.Descriptor, ref.Descriptor), reviewNearest)
		}
		doubt := 0.0
		if len(nearest) > 0 {
			var sum float32
			for _, d := range nearest {
				sum += d
			}
			doubt = float64(sum / float32(len(nearest)))
		}
		scores = append(scores, scored{f.ID, doubt})
	}
	sort.SliceStable(scores, func(i, j int) bool {
		if scores[i].doubt != scores[j].doubt {
			return scores[i].doubt > scores[j].doubt
		}
		return scores[i].id < scores[j].id
	})
	if len(scores) > limit {
		scores = scores[:limit]
	}

	ids := make([]int, len(scores))
	for i, s := range scores {
		ids[i] = s.id
	}
	var faces []*models.ImageFace
	if err := db.Joins("Media").Where("image_faces.id IN (?)", ids).Find(&faces).Error; err != nil {
		return nil, err
	}
	byID := make(map[int]*models.ImageFace, len(faces))
	for _, f := range faces {
		byID[f.ID] = f
	}
	for _, s := range scores {
		if f := byID[s.id]; f != nil {
			review.Faces = append(review.Faces, &models.ReviewFace{ImageFace: f, Doubt: s.doubt})
		}
	}
	return review, nil
}

// spreadSample returns at most n of the rows, spread over all of them.
func spreadSample(rows []reviewRow, n int) []reviewRow {
	if len(rows) <= n {
		return rows
	}
	sample := make([]reviewRow, n)
	for i := range sample {
		sample[i] = rows[i*len(rows)/n]
	}
	return sample
}

func squaredDistance(a, b []float32) float32 {
	if len(a) != len(b) {
		return 4
	}
	var sum float32
	for i := range a {
		d := a[i] - b[i]
		sum += d * d
	}
	return sum
}

// insertNearestN keeps the n smallest distances, in order.
func insertNearestN(distances []float32, d float32, n int) []float32 {
	i := sort.Search(len(distances), func(i int) bool { return distances[i] > d })
	if i >= n {
		return distances
	}
	distances = append(distances, 0)
	copy(distances[i+1:], distances[i:])
	distances[i] = d
	if len(distances) > n {
		distances = distances[:n]
	}
	return distances
}
