package data

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"testing"

	"github.com/devboy/stellwerk/internal/gear"
)

func TestTheGearHoldsTogether(t *testing.T) {
	devices, err := Gear()
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range devices {
		if err := g.Validate(); err != nil {
			t.Error(err)
		}
	}
	// A field nobody reads is a misspelling.
	names, err := fs.Glob(files, "gear/*/*/gear.json")
	if err != nil || len(names) == 0 {
		t.Fatal("there is no gear", err)
	}
	for _, name := range names {
		content, err := files.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		decoder := json.NewDecoder(bytes.NewReader(content))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(new(gear.Gear)); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
