package project

import (
	"encoding/json"
	"os"
	"testing"
)

// The web app applies some rules before it asks. testdata/rules.json holds both sides to the same answers.
func TestRulesSharedWithTheWebApp(t *testing.T) {
	data, err := os.ReadFile("testdata/rules.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases struct {
		URLs []struct {
			URL  string
			Safe bool
		}
		Values []struct {
			Control Control
			Value   any
			Valid   bool
		}
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases.URLs {
		if safeURL(c.URL) != c.Safe {
			t.Errorf("address %q: safe should be %v", c.URL, c.Safe)
		}
	}
	for _, c := range cases.Values {
		if controlValueValid(c.Control, c.Value) != c.Valid {
			t.Errorf("value %#v of %+v: valid should be %v", c.Value, c.Control, c.Valid)
		}
	}
}
