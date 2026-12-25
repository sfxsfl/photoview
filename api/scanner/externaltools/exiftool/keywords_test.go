package exiftool

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestKeywords(t *testing.T) {
	var k Keywords
	require.NoError(t, json.Unmarshal([]byte(`{
		"Keywords": ["Griechenland", 2018],
		"Subject": "Urlaub",
		"XPKeywords": "Familie;Strand"
	}`), &k))
	assert.Equal(t, []string{"Griechenland", "2018", "Urlaub", "Familie", "Strand"}, k.All())

	var none Keywords
	require.NoError(t, json.Unmarshal([]byte(`{"Model": "x"}`), &none))
	assert.Empty(t, none.All())
}
