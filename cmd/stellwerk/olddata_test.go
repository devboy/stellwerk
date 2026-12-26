package main

import (
	"crypto/sha256"
	"encoding/json"
	"io/fs"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	shipped "github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

const (
	rene    = "make-noise/rene"
	pamelas = "alm-busy-circuits/pamelas-new-workout"
	maths   = "make-noise/maths"
	own     = "maker/own-one"
	// Shipped, but newer than the data folder.
	newer = "strymon/magneto"
)

// oldProject is a project.json as the app wrote it before racks left the library out: a copy of the then library, with
// some modules in forms that have been corrected since, one that its user changed, and one of their own.
func oldProject(t *testing.T, modules library.Library) project.Project {
	t.Helper()
	at := map[string]project.Definition{}
	for _, d := range modules {
		at[d.ID] = d
	}
	earlier := func(name string) project.Definition {
		content, err := os.ReadFile(filepath.Join("../../internal/library/testdata", name))
		if err != nil {
			t.Fatal(err)
		}
		var d project.Definition
		if err := json.Unmarshal(content, &d); err != nil {
			t.Fatal(err)
		}
		return d
	}
	edited := at[maths]
	edited.Model = "Maths, as I call it"
	mine := at[maths]
	mine.ID, mine.Model = own, "My own one"

	p := project.Blank()
	p.Definitions = []project.Definition{earlier("rene-earlier.json"), earlier("pamelas-earlier.json"), edited, mine}
	for _, d := range modules {
		if !slices.Contains([]string{rene, pamelas, maths, newer}, d.ID) && len(p.Definitions) < 40 {
			p.Definitions = append(p.Definitions, d)
		}
	}
	p.Instances = []project.Instance{
		{ID: "pam", DefinitionID: pamelas, Status: "off-rack", Values: map[string]any{}},
		{ID: "maths", DefinitionID: maths, Status: "off-rack", Values: map[string]any{}, Notes: "mine"},
	}
	p.Patch.Connections = []project.Connection{{ID: "c1",
		From: project.Endpoint{InstanceID: "pam", PortID: p.Definitions[1].Ports[0].ID},
		To:   project.Endpoint{InstanceID: "maths", PortID: edited.Ports[0].ID}}}
	return p
}

// files is what a data folder holds.
func files(t *testing.T, dir string) map[string][32]byte {
	t.Helper()
	found := map[string][32]byte{}
	err := filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || strings.HasSuffix(path, ".lock") {
			return err
		}
		content, err := os.ReadFile(path)
		found[path] = sha256.Sum256(content)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func TestAnOlderDataFolderKeepsItsRacksAndOffersTheWholeLibrary(t *testing.T) {
	modules, err := shipped.Library()
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "project.json")
	old := oldProject(t, modules)
	content, err := json.MarshalIndent(old, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}
	// A variation beside it, stored the old way too.
	seed, err := filestore.OpenProject(path, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	planner := filestore.OpenPlanning(filepath.Join(dir, "planning"), seed, nil, filestore.OpenDesks(filepath.Join(dir, "planning", "desks")))
	_, revision, err := planner.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	list, _, err := planner.Copy("rack", "Variation", revision)
	if err != nil {
		t.Fatal(err)
	}
	version := list.Versions[1].ID

	start := func() http.Handler {
		rack, err := filestore.OpenProject(path, "", modules)
		if err != nil {
			t.Fatal(err)
		}
		return newAPI(dir, rack, app.Ports{Library: modules})
	}
	get := func(h http.Handler, at string, into any) string {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/"+at, nil))
		if w.Code != http.StatusOK {
			t.Fatalf("%s: %d %s", at, w.Code, w.Body)
		}
		if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
			t.Fatal(err)
		}
		return w.Header().Get("ETag")
	}
	check := func(h http.Handler) (contract.RackState, string) {
		t.Helper()
		var listed contract.LibraryIndex
		get(h, "library", &listed)
		if len(listed.Modules) != len(modules) || !slices.ContainsFunc(listed.Modules, func(e library.Entry) bool { return e.ID == newer }) {
			t.Fatalf("%d modules offered of %d", len(listed.Modules), len(modules))
		}
		var current contract.RackState
		etag := get(h, "project", &current)
		for _, at := range []string{"project", "planning/versions/" + version + "/project"} {
			var state contract.RackState
			get(h, at, &state)
			p := state.Project
			same(t, at+" instances", p.Instances, old.Instances)
			same(t, at+" case", p.Case, old.Case)
			same(t, at+" patch", p.Patch, old.Patch)
			held := map[string]project.Definition{}
			for _, d := range p.Definitions {
				held[d.ID] = d
			}
			// What is the user's, as the file has it. Of the library's, only what is used, as the library has it now.
			if got := slices.Sorted(maps.Keys(held)); !slices.Equal(got, []string{pamelas, maths, own}) {
				t.Fatalf("%s holds %v", at, got)
			}
			same(t, at+" used earlier form", held[pamelas], modules[slices.IndexFunc(modules, func(d project.Definition) bool { return d.ID == pamelas })])
			same(t, at+" edited", held[maths], old.Definitions[2])
			same(t, at+" own", held[own], old.Definitions[3])
		}
		return current, etag
	}

	before := files(t, dir)
	h := start()
	state, etag := check(h)
	if !reflect.DeepEqual(files(t, dir), before) {
		t.Fatal("opening wrote to the data folder")
	}

	body, err := json.Marshal(state.Project)
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodPut, "/api/project", strings.NewReader(string(body)))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("If-Match", etag)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("save: %d %s", w.Code, w.Body)
	}
	check(start())
}

func same(t *testing.T, what string, got, want any) {
	t.Helper()
	left, _ := json.Marshal(got)
	right, _ := json.Marshal(want)
	if string(left) != string(right) {
		t.Fatalf("%s differ:\n%.600s\n%.600s", what, left, right)
	}
}
