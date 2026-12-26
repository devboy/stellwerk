package library_test

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// later is the library of twoModules as a later version of the app ships it.
func later(change func(a *project.Definition)) library.Library {
	l := library.Library(twoModules().Definitions)
	change(&l[0])
	return l
}

func ids(modules []project.Definition) []string {
	out := []string{}
	for _, d := range modules {
		out = append(out, d.ID)
	}
	return out
}

func TestARackFollowsABetterLibrary(t *testing.T) {
	rack, own := library.Split(twoModules(), twoModules().Definitions)
	better := later(func(a *project.Definition) {
		a.HP, a.Description = 10, "Said better."
		a.Ports = append(a.Ports, project.Port{ID: "new", Label: "New", XMM: 25, YMM: 110, Direction: "in"})
	})
	got := library.Join(rack, better, own)
	if got.Definitions[0].HP != 10 || got.Definitions[0].Description != "Said better." || len(got.Definitions[0].Ports) != 3 {
		t.Fatalf("not followed: %+v", got.Definitions[0])
	}
}

func TestACableKeepsAJackTheLibraryNoLongerHas(t *testing.T) {
	rack, own := library.Split(twoModules(), twoModules().Definitions)
	// The cable goes from "out" of module a; "in" of it is free.
	dropped := later(func(a *project.Definition) { a.Ports = []project.Port{} })
	got := library.Join(rack, dropped, own)
	if ports := got.Definitions[0].Ports; len(ports) != 1 || ports[0].ID != "out" || ports[0].XMM != 5 {
		t.Fatalf("jacks: %+v", ports)
	}
	if _, err := project.Validate(got); err != nil || len(got.Patch.Connections) != 1 {
		t.Fatalf("the cable is lost: %v", err)
	}
	if len(dropped[0].Ports) != 0 {
		t.Fatal("the library itself was changed")
	}
}

func TestASettingTheModuleCanNoLongerTakeIsNoted(t *testing.T) {
	p := twoModules()
	p.Instances[0].Notes = "Keep."
	rack, own := library.Split(p, p.Definitions)
	renamed := later(func(a *project.Definition) { a.Controls[0].ID = "gain" })
	got := library.Join(rack, renamed, own)
	x := got.Instances[0]
	if len(x.Values) != 0 || !strings.HasPrefix(x.Notes, "Keep.\n") || !strings.Contains(x.Notes, "level 0.25") {
		t.Fatalf("values %v, note %q", x.Values, x.Notes)
	}
	if got.Instances[1].Values["level"] != 0.75 || got.Instances[1].Notes != "" {
		t.Fatalf("another module was touched: %+v", got.Instances[1])
	}
	if _, err := project.Validate(got); err != nil {
		t.Fatal(err)
	}
	if p.Instances[0].Values["level"] != 0.25 {
		t.Fatal("the rack that was read was changed")
	}
}

func TestARackCarriesWhatItUsesAndWhatIsItsOwn(t *testing.T) {
	p := twoModules()
	light := func(known library.Library) []string {
		t.Helper()
		got, err := library.Follow(p, known, p.Definitions)
		if err != nil {
			t.Fatal(err)
		}
		return ids(got.Definitions)
	}
	if got := light(p.Definitions); !slices.Equal(got, []string{"a", "b"}) {
		t.Fatalf("an unused module of the library stayed: %v", got)
	}
	changed := stored(t, p.Definitions)
	changed[1].Model = "As the library has it now"
	if got := light(changed); !slices.Equal(got, []string{"a", "b", "unused"}) {
		t.Fatalf("a changed module was dropped: %v", got)
	}
	if got := light(library.Library{}); !slices.Equal(got, []string{"a", "b", "unused"}) {
		t.Fatalf("an own module was dropped: %v", got)
	}
}

// A data file from before racks left the library out holds a copy of every module as it was shipped then.
func TestAnUnusedCopyOfAnEarlierFormGivesWayToTheLibrary(t *testing.T) {
	content, err := os.ReadFile("testdata/rene-earlier.json")
	if err != nil {
		t.Fatal(err)
	}
	var copied project.Definition
	if err := json.Unmarshal(content, &copied); err != nil {
		t.Fatal(err)
	}
	shipped, err := data.Library()
	if err != nil {
		t.Fatal(err)
	}
	edited := copied
	edited.Model = "René, as I call it"
	for _, step := range []struct {
		held project.Definition
		kept int
	}{{copied, 0}, {edited, 1}} {
		p := project.Blank()
		p.Definitions = []project.Definition{step.held}
		got, err := library.Follow(p, shipped, p.Definitions)
		if err != nil || len(got.Definitions) != step.kept {
			t.Fatalf("%s: %d kept (%v)", step.held.Model, len(got.Definitions), err)
		}
		// One that is used stays as it was, edited or not.
		p.Instances = []project.Instance{{ID: "one", DefinitionID: step.held.ID, Status: "off-rack", Values: map[string]any{}}}
		known, err := shipped.Modules([]string{step.held.ID})
		if err != nil {
			t.Fatal(err)
		}
		if _, own := library.Split(p, known); len(own) != 1 {
			t.Fatalf("%s in use is not kept as it was", step.held.Model)
		}
	}
}

func TestAnEarlierFormThatTheRackDoesNotHoldYetIsTheLibrarys(t *testing.T) {
	content, err := os.ReadFile("testdata/rene-earlier.json")
	if err != nil {
		t.Fatal(err)
	}
	var copied project.Definition
	if err := json.Unmarshal(content, &copied); err != nil {
		t.Fatal(err)
	}
	shipped, err := data.Library()
	if err != nil {
		t.Fatal(err)
	}
	// As a step of a history from before has it, which the stored rack no longer holds.
	p := project.Blank()
	p.Definitions = []project.Definition{copied}
	p.Instances = []project.Instance{{ID: "one", DefinitionID: copied.ID, Status: "off-rack", Values: map[string]any{}}}
	got, err := library.Follow(p, shipped, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, own := library.Split(got, shipped); len(own) != 0 {
		t.Fatalf("an unedited module stayed behind as own: %+v", own[0].ID)
	}
}

func TestAFullNoteDoesNotLoseASetting(t *testing.T) {
	p := twoModules()
	p.Definitions = library.Stamped(p.Definitions)
	p.Instances[0].Notes = strings.Repeat("n", project.MaxNoteBytes)
	renamed := library.Library(twoModules().Definitions)
	renamed[0].Controls = []project.Control{{ID: "gain", Label: "Gain", XMM: 10, YMM: 20, Kind: "knob"}}
	got, err := library.Follow(p, library.Stamped(renamed), nil)
	if err != nil {
		t.Fatal(err)
	}
	x := got.Instances[0]
	if x.Notes != p.Instances[0].Notes || x.Settings["was.level"] != 0.25 || len(x.Values) != 0 {
		t.Fatalf("values %v, settings %v, note of %d bytes", x.Values, x.Settings, len(x.Notes))
	}
	if _, err := project.Validate(got); err != nil {
		t.Fatal(err)
	}
}
