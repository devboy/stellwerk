package library

import (
	"maps"
	"slices"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

// Ship makes these forms of modules count as ones the library has had, until the test ends.
func Ship(t testing.TB, modules ...project.Definition) {
	before := maps.Clone(earlier)
	t.Cleanup(func() { earlier = before })
	for _, d := range modules {
		earlier[d.ID] = append(slices.Clip(earlier[d.ID]), Fingerprint(d))
	}
}
