package exiftool

import (
	"encoding/json"
	"strconv"
	"strings"
)

// TextList is a tag exiftool gives as one value or as a list: a keyword
// alone is a string, or a number with -n, like 2018; several are a list.
type TextList []string

func (l *TextList) UnmarshalJSON(data []byte) error {
	var values []any
	if err := json.Unmarshal(data, &values); err != nil {
		var value any
		if err := json.Unmarshal(data, &value); err != nil {
			return err
		}
		values = []any{value}
	}
	for _, value := range values {
		switch v := value.(type) {
		case string:
			*l = append(*l, v)
		case float64:
			*l = append(*l, strconv.FormatFloat(v, 'f', -1, 64))
		}
	}
	return nil
}

// Keywords are the keywords of a photo, written by programs like Picasa,
// Lightroom or Windows: IPTC keywords, the XMP subject and the Windows
// keywords, which are one text separated by semicolons.
type Keywords struct {
	Keywords   TextList
	Subject    TextList
	XPKeywords TextList
}

// All returns the keywords of all tags, possibly with doubles.
func (k Keywords) All() []string {
	all := append(append([]string{}, k.Keywords...), k.Subject...)
	for _, text := range k.XPKeywords {
		all = append(all, strings.Split(text, ";")...)
	}
	return all
}
