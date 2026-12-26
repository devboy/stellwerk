package library_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

func twoModules() project.Project {
	module := func(id string) project.Definition {
		return project.Definition{
			ID: id, Manufacturer: "Maker", Model: "Module " + id, HP: 8, PanelHeightMM: 128.5, Sources: []project.Source{},
			Ports:    []project.Port{{ID: "out", Label: "Out", XMM: 5, YMM: 110, Direction: "out"}, {ID: "in", Label: "In", XMM: 15, YMM: 110, Direction: "in"}},
			Controls: []project.Control{{ID: "level", Label: "Level", XMM: 10, YMM: 20, Kind: "knob"}},
		}
	}
	p := project.Blank()
	p.Definitions = []project.Definition{module("a"), module("unused"), module("b")}
	p.Instances = []project.Instance{
		{ID: "one", DefinitionID: "a", Status: "off-rack", Values: map[string]any{"level": 0.25}},
		{ID: "two", DefinitionID: "b", Status: "off-rack", Values: map[string]any{"level": 0.75}},
	}
	p.Patch.Connections = []project.Connection{{ID: "c1", From: project.Endpoint{InstanceID: "one", PortID: "out"}, To: project.Endpoint{InstanceID: "two", PortID: "in"}}}
	return p
}

func equal(t *testing.T, got, want any) {
	t.Helper()
	left, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	right, err := json.Marshal(want)
	if err != nil {
		t.Fatal(err)
	}
	if string(left) != string(right) {
		t.Fatalf("differ:\n%.2000s\n%.2000s", left, right)
	}
}

// stored sends a value through its file form.
func stored[T any](t *testing.T, value T) T {
	t.Helper()
	data, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	var back T
	if err := json.Unmarshal(data, &back); err != nil {
		t.Fatal(err)
	}
	return back
}

func splitAndJoin(t *testing.T, p project.Project) {
	t.Helper()
	rack, own := library.Split(p, nil)
	equal(t, library.Join(stored(t, rack), stored(t, own)), p)
}

func TestSplitAndJoinLoseNothing(t *testing.T) {
	p := twoModules()
	splitAndJoin(t, p)
	rack, own := library.Split(p, p.Definitions)
	if len(own) != 0 || len(rack.Modules) != 2 {
		t.Fatalf("against its own library: %d own, %d referenced", len(own), len(rack.Modules))
	}
	changed := p.Definitions[0]
	changed.Model = "Renamed"
	if _, own := library.Split(p, library.Library{changed, p.Definitions[1], p.Definitions[2]}); len(own) != 1 || own[0].ID != "a" {
		t.Fatalf("a changed module is not kept as own: %v", own)
	}
}

func TestMissingModuleStandsInUntilItIsBack(t *testing.T) {
	p := twoModules()
	rack, _ := library.Split(p, nil)
	without := library.Join(stored(t, rack), library.Library{p.Definitions[0]})
	if _, err := project.Validate(without); err != nil {
		t.Fatalf("a rack with a missing module cannot be opened: %v", err)
	}
	missing := without.Definitions[1]
	if !missing.StandIn || missing.Model != "Module b" || missing.HP != 8 || len(missing.Ports) != 2 || len(without.Patch.Connections) != 1 {
		t.Fatalf("stand-in: %+v", missing)
	}
	again, own := library.Split(without, library.Library{p.Definitions[0]})
	if len(own) != 0 {
		t.Fatalf("a stand-in was saved as a module: %v", own)
	}
	equal(t, again, rack)
	equal(t, library.Join(again, p.Definitions), p)
}

func TestMergeNamesModulesWithTwoForms(t *testing.T) {
	p := twoModules()
	other := stored(t, p.Definitions)
	other[2].Model = "Older"
	merged, differing := library.Merge(p.Definitions, other)
	if len(merged) != 3 || !slices.Equal(differing, []string{"b"}) || merged[2].Model != "Module b" {
		t.Fatalf("%d %v", len(merged), differing)
	}
}

// STELLWERK_DATA names a copy of a data folder. Its project and versions are opened, split, joined again and compared.
func TestGivenData(t *testing.T) {
	dir := os.Getenv("STELLWERK_DATA")
	if dir == "" {
		t.Skip("no data folder given")
	}
	files, err := filepath.Glob(filepath.Join(dir, "planning", "versions", "*.json"))
	if err != nil {
		t.Fatal(err)
	}
	libraries := []library.Library{}
	for _, file := range append([]string{filepath.Join(dir, "project.json")}, files...) {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		p, err := project.DecodeJSON(data)
		if err != nil {
			t.Fatalf("%s: %v", filepath.Base(file), err)
		}
		splitAndJoin(t, p)
		rack, own := library.Split(p, nil)
		text, _ := json.Marshal(rack)
		t.Logf("%s: %d modules in the library, %d used, rack file %d KB of %d KB", filepath.Base(file), len(own), len(rack.Modules), len(text)/1024, len(data)/1024)
		libraries = append(libraries, own)
	}
	merged, differing := library.Merge(libraries...)
	t.Logf("one library of all: %d modules, in two forms: %v", len(merged), differing)
}

func TestModulesAreNamedByMakerAndModel(t *testing.T) {
	p := twoModules()
	p.Definitions[0].ID, p.Instances[0].DefinitionID = "xaoc-devices/belgrad", "xaoc-devices/belgrad"
	if _, err := project.Validate(p); err != nil {
		t.Fatal(err)
	}
	splitAndJoin(t, p)
	for _, unsafe := range []string{"../belgrad", "xaoc-devices/..", "a/b/c", "/belgrad", "xaoc-devices/"} {
		p.Definitions[1].ID = unsafe
		if _, err := project.Validate(p); err == nil {
			t.Errorf("%q was accepted", unsafe)
		}
	}
}
