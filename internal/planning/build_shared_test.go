package planning

import (
	"encoding/json"
	"maps"
	"os"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

// The web app tells on its own whether a change rebuilds the rack. testdata/builds.json holds both sides to the same answers.
func TestBuildIdentitySharedWithTheWebApp(t *testing.T) {
	data, err := os.ReadFile("testdata/builds.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases struct {
		Project map[string]json.RawMessage
		Changes []struct {
			Name      string
			SameBuild bool
			Replaces  map[string]json.RawMessage
		}
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	decode := func(parts map[string]json.RawMessage) project.Project {
		whole, err := json.Marshal(parts)
		if err != nil {
			t.Fatal(err)
		}
		p, err := project.DecodeJSON(whole)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	before := buildOf(decode(cases.Project))
	for _, change := range cases.Changes {
		after := maps.Clone(cases.Project)
		maps.Copy(after, change.Replaces)
		if (buildOf(decode(after)) == before) != change.SameBuild {
			t.Errorf("%s: the same build should be %v", change.Name, change.SameBuild)
		}
	}
}
