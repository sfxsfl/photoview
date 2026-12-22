package models

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestFaceRectangleRotated(t *testing.T) {
	// a face in the top left corner of a landscape photo
	rect := FaceRectangle{MinX: 0.1, MaxX: 0.3, MinY: 0.2, MaxY: 0.5}

	// turned clockwise, the top left corner becomes the top right one
	assert.InDeltaMapValues(t,
		map[string]float64{"minX": 0.5, "maxX": 0.8, "minY": 0.1, "maxY": 0.3},
		rectMap(rect.Rotated(90)), 1e-9)

	assert.InDeltaMapValues(t,
		map[string]float64{"minX": 0.7, "maxX": 0.9, "minY": 0.5, "maxY": 0.8},
		rectMap(rect.Rotated(180)), 1e-9)

	assert.InDeltaMapValues(t, rectMap(rect.Rotated(270)), rectMap(rect.Rotated(-90)), 1e-9)
	assert.InDeltaMapValues(t, rectMap(rect), rectMap(rect.Rotated(90).Rotated(270)), 1e-9)
	assert.Equal(t, rect, rect.Rotated(360))
}

func rectMap(r FaceRectangle) map[string]float64 {
	return map[string]float64{"minX": r.MinX, "maxX": r.MaxX, "minY": r.MinY, "maxY": r.MaxY}
}
