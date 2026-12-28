package browser_test

import (
	"bytes"
	"encoding/json"
	"maps"
	"slices"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

const octatrack = "elektron/octatrack-mkii"

func withGear(t *testing.T) browser.Core {
	t.Helper()
	devices, err := data.Gear()
	if err != nil {
		t.Fatal(err)
	}
	core := shipped()
	core.Gear = devices
	return core
}

func put(thing desk.Thing) []desk.DeskOp {
	return []desk.DeskOp{{Put: &desk.PutThing{Thing: thing}}}
}

func TestADeskIsKeptBesideTheRacksAndLeavesThemAsTheyWere(t *testing.T) {
	core, k := withGear(t), newKept()
	must[contract.RackState](t, core, k, "saveRack", moved(load(t, core, k, ""), 4), nil)
	must[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{Name: "Second", FromID: planning.RackID, Revision: list(t, core, k).Revision}, nil)
	before := maps.Clone(k.records)

	made := must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Ops: put(desk.Thing{ID: "left", Rack: planning.RackID})}, nil)
	made = must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: made.Revision, Ops: put(desk.Thing{ID: "ot", Gear: octatrack})}, nil)
	for name, record := range k.records {
		if was, there := before[name]; !there && name != "desk/d" || there && string(was) != string(record) {
			t.Errorf("the desk wrote the record %s", name)
		}
	}
	desks := must[contract.DeskList](t, core, k, "loadDesks", contract.None{}, nil)
	if len(desks.Desks) != 1 || desks.Desks[0].Revision != made.Revision || !jsonEqual(t, desks.Desks[0].Desk, made.Desk) {
		t.Errorf("kept %+v, made %+v", desks, made)
	}
	// The records of an earlier Stellwerk, without a desk, and one with a desk it does not know, open alike.
	old := newKept()
	old.records = before
	if a, b := load(t, core, old, ""), load(t, core, k, ""); a.Revision != b.Revision {
		t.Error("the rack is another one with a desk around it")
	}
	if a, b := list(t, core, old), list(t, core, k); a.Revision != b.Revision {
		t.Error("the list is another one with a desk around it")
	}
}

func TestADeskTakesOnlyRacksGearAndValuesThereAre(t *testing.T) {
	core, k := withGear(t), newKept()
	made := must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Ops: put(desk.Thing{ID: "ot", Gear: octatrack})}, nil)
	set := func(values map[string]any) []desk.DeskOp {
		return []desk.DeskOp{{Set: &desk.SetValues{Thing: "ot", Values: values}}}
	}
	for says, ops := range map[string][]desk.DeskOp{
		"a rack that is not there": put(desk.Thing{ID: "right", Rack: "gone"}),
		"gear that is not there":   put(desk.Thing{ID: "x", Gear: "maker/gone"}),
		"a control it has not":     set(map[string]any{"sub": 1.0}),
		"a value out of range":     set(map[string]any{"crossfader": 500.0}),
	} {
		_, err := do[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: made.Revision, Ops: ops}, nil)
		if kindOf(err) != contract.Invalid {
			t.Errorf("%s: %v", says, err)
		}
	}
	turned := must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: made.Revision, Ops: set(map[string]any{"crossfader": 64.0, "power": "on"})}, nil)
	if _, err := do[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "three", Desk: "d", Base: made.Revision, Ops: turned.Back}, nil); kindOf(err) != contract.Conflict {
		t.Errorf("a change on an older state: %v", err)
	}
	// Gear that this Stellwerk does not know stays, and the rest of the desk can still be changed.
	core.Gear = nil
	moved := []desk.DeskOp{{Place: &desk.PlaceThing{Thing: "ot", Place: desk.Place{X: 4}}}}
	must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "four", Desk: "d", Base: turned.Revision, Ops: moved}, nil)
}

// laidOut puts the rack, a copy of it and an Octatrack on a desk and gives the copy's id.
func laidOut(t *testing.T, core browser.Core, k *kept) (contract.ChangedDesk, string) {
	t.Helper()
	planned := must[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{Name: "Second", FromID: planning.RackID, Revision: list(t, core, k).Revision}, nil)
	second := planned.Workspace.Versions[1].ID
	made := must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Ops: []desk.DeskOp{
		{Put: &desk.PutThing{Thing: desk.Thing{ID: "left", Rack: planning.RackID}}},
		{Put: &desk.PutThing{Thing: desk.Thing{ID: "right", Rack: second}}},
		{Put: &desk.PutThing{Thing: desk.Thing{ID: "ot", Gear: octatrack}}},
	}}, nil)
	return made, second
}

func desksOf(t *testing.T, core browser.Core, k *kept) []desk.Desk {
	t.Helper()
	held := []desk.Desk{}
	for _, d := range must[contract.DeskList](t, core, k, "loadDesks", contract.None{}, nil).Desks {
		if !d.Desk.Bare() {
			held = append(held, d.Desk)
		}
	}
	return held
}

func TestDesksGoAndComeBackWithEverything(t *testing.T) {
	core, k := withGear(t), newKept()
	without := must[contract.File](t, core, k, "saveEverything", contract.None{}, nil).Content
	made, _ := laidOut(t, core, k)
	with := must[contract.File](t, core, k, "saveEverything", contract.None{}, nil).Content
	if !bytes.Contains(manifestOf(t, without), []byte(`"format":1`)) || !bytes.Contains(manifestOf(t, with), []byte(`"format":3`)) {
		t.Error("only a file with a desk may ask for a newer Stellwerk")
	}
	open := func(k *kept, file []byte) {
		t.Helper()
		must[contract.None](t, core, k, "openEverything", struct{}{}, map[string][]byte{"archive": file})
	}
	undo := func(k *kept) {
		t.Helper()
		must[contract.None](t, core, k, "undoOpening", contract.None{}, nil)
	}

	fresh := newKept()
	open(fresh, with)
	if got := desksOf(t, core, fresh); len(got) != 1 || !jsonEqual(t, got[0], made.Desk) {
		t.Fatalf("the desk is not as it was: %+v", got)
	}
	undo(fresh)
	if got := desksOf(t, core, fresh); len(got) != 0 {
		t.Fatalf("the desk of the file is still here: %+v", got)
	}

	open(k, without)
	if got := desksOf(t, core, k); len(got) != 0 {
		t.Fatalf("a desk without its racks is still here: %+v", got)
	}
	undo(k)
	if got := desksOf(t, core, k); len(got) != 1 || !jsonEqual(t, got[0], made.Desk) {
		t.Fatalf("the desk did not come back: %+v", got)
	}
}

// What a Stellwerk without desks set aside does not say anything about them.
func TestWhatWasSetAsideBeforeThereWereDesksLeavesThemAlone(t *testing.T) {
	core, k := withGear(t), newKept()
	file := must[contract.File](t, core, k, "saveEverything", contract.None{}, nil).Content
	must[contract.None](t, core, k, "openEverything", struct{}{}, map[string][]byte{"archive": file})
	var aside map[string]json.RawMessage
	if err := json.Unmarshal(k.records["before"], &aside); err != nil {
		t.Fatal(err)
	}
	if _, there := aside["Desks"]; !there {
		t.Fatalf("desks are not set aside: %s", k.records["before"])
	}
	delete(aside, "Desks")
	k.records["before"], _ = json.Marshal(aside)
	laidOut(t, core, k)
	must[contract.None](t, core, k, "undoOpening", contract.None{}, nil)
	if len(desksOf(t, core, k)) != 1 {
		t.Error("the desk is gone")
	}
}

func TestADeskGoesToSomebodyWithItsRacksAndTheirsAreRecognised(t *testing.T) {
	core, a, b := withGear(t), newKept(), newKept()
	made, second := laidOut(t, core, a)
	file := must[contract.File](t, core, a, "saveDeskFile", contract.DeskQuery{Desk: "d"}, nil).Content

	found := read(t, core, b, file)
	if found.Kind != "desk" || found.Desk == nil || !jsonEqual(t, *found.Desk, made.Desk) || len(found.Members) != 2 || found.Members[1] != (contract.FileMember{ID: second, Name: "Second"}) {
		t.Fatalf("%+v", found)
	}
	look := func(k *kept, file []byte, target string) contract.FileContent {
		t.Helper()
		return must[contract.FileContent](t, core, k, "readRackFile", contract.FileLook{Member: second, Target: target}, map[string][]byte{"file": file})
	}
	if one := look(b, file, ""); one.Kind != "rack" || one.Relation != planning.RelationNew || one.Name != "Second" {
		t.Fatalf("%+v", one)
	}
	opened := must[contract.PlanningState](t, core, b, "openRackFile", contract.FileOpening{Member: second, As: contract.OpenNew, Revision: list(t, core, b).Revision}, map[string][]byte{"file": file})
	theirs := opened.Workspace.Versions[len(opened.Workspace.Versions)-1].ID
	if again := look(b, file, ""); again.Relation != planning.RelationSame || again.Target != theirs {
		t.Fatalf("%+v", again)
	}
	// The rack comes back further along, in a file of its own, and belongs to the one that left on the desk.
	moveTo(t, core, b, theirs, 30)
	relation(t, core, a, saveFile(t, core, b, theirs), planning.RelationFurther, second)

	if _, err := do[contract.FileContent](t, core, b, "readRackFile", contract.FileLook{Member: "gone"}, map[string][]byte{"file": file}); kindOf(err) != contract.Invalid {
		t.Errorf("a rack that is not in the file: %v", err)
	}
	if _, err := do[contract.File](t, core, b, "saveDeskFile", contract.DeskQuery{Desk: "gone"}, nil); kindOf(err) != contract.Invalid {
		t.Errorf("a desk that is not there: %v", err)
	}
}

// A deleted rack keeps its place on the desk. Neither it nor what is plugged into it goes to anybody else.
func TestADeletedRackStaysOnItsDeskAndLeavesByNoWay(t *testing.T) {
	core, k := withGear(t), newKept()
	made, second := laidOut(t, core, k)
	// The last rack of all cannot be deleted, so there is one beside the desk.
	must[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{Name: "Third", FromID: planning.RackID, Revision: list(t, core, k).Revision}, nil)
	jack := func(thing, module, port string) desk.DeskEnd {
		return desk.DeskEnd{Thing: thing, Instance: module, Port: port}
	}
	in := func(rack string) string { return load(t, core, k, rack).Project.Instances[0].ID }
	plug := func(id string, from desk.DeskEnd) desk.DeskOp {
		return desk.DeskOp{Connect: &desk.ConnectCable{Cable: desk.DeskCable{ID: id, From: from, To: desk.DeskEnd{Thing: desk.Speakers, Port: "left"}}}}
	}
	made = must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: made.Revision, Ops: []desk.DeskOp{
		plug("of-left", jack("left", in(""), "out")), plug("of-right", jack("right", in(second), "out")), plug("of-gear", jack("ot", "", "main-l")),
	}}, nil)

	for _, gone := range []struct {
		racks         []string
		things        int
		cables        int
		link, archive string
	}{
		{[]string{second}, 2, 2, "", `"format":3`},
		{[]string{planning.RackID, second}, 1, 1, "6.", `"format":8`},
	} {
		listed := list(t, core, k)
		for i, version := range listed.Workspace.Versions {
			if slices.Contains(gone.racks, version.ID) {
				listed.Workspace.Versions[i].DeletedAt = "2026-12-28T10:00:00Z"
			}
		}
		must[contract.PlanningState](t, core, k, "savePlanning", contract.PlanningSave{Revision: listed.Revision, Workspace: listed.Workspace}, nil)

		file := must[contract.File](t, core, k, "saveDeskFile", contract.DeskQuery{Desk: "d"}, nil).Content
		found := read(t, core, newKept(), file)
		if len(found.Desk.Things) != gone.things || len(found.Desk.Cables) != gone.cables || len(found.Members) != 2-len(gone.racks) {
			t.Errorf("without %v the file has %+v with %+v", gone.racks, found.Desk, found.Members)
		}
		if !bytes.Contains(manifestOf(t, file), []byte(gone.archive)) {
			t.Errorf("without %v the file is not of %s", gone.racks, gone.archive)
		}
		code := must[contract.Link](t, core, k, "makeLink", contract.LinkOrder{Desk: "d"}, nil).Code
		table := must[contract.LinkedRack](t, core, newKept(), "readLink", contract.LinkCode{Code: code}, nil).Table
		if !strings.HasPrefix(code, gone.link) || len(table.Desk.Things) != gone.things || len(table.Desk.Cables) != gone.cables || len(table.Racks) != 2-len(gone.racks) {
			t.Errorf("without %v the link %.4s has %+v", gone.racks, code, table)
		}
		if kept := desksOf(t, core, k); !jsonEqual(t, kept[0], made.Desk) {
			t.Errorf("the desk itself has changed: %+v", kept[0])
		}
	}
}

// Their next state is held against the rack on the desk, whose cables it could cost, not against the variation beside it.
func TestTheRackOnTheDeskMeetsTheFileBeforeAVariationOfIt(t *testing.T) {
	core, a, b := withGear(t), newKept(), newKept()
	_, second := laidOut(t, core, a)
	theirs := saveFile(t, core, a, second)
	opened := open(t, core, b, theirs, contract.OpenNew, "")
	away := opened.Workspace.Versions[len(opened.Workspace.Versions)-1].ID
	moveTo(t, core, a, second, 12)
	moveTo(t, core, b, away, 30)
	next := saveFile(t, core, b, away)
	relation(t, core, a, next, planning.RelationBoth, second)
	varied := open(t, core, a, next, contract.OpenVariation, second)
	variation := varied.Workspace.Versions[len(varied.Workspace.Versions)-1].ID
	relation(t, core, a, next, planning.RelationSame, variation)
	moveTo(t, core, b, away, 34)
	relation(t, core, a, saveFile(t, core, b, away), planning.RelationBoth, second)
}

func TestADeskOfANewerStellwerkIsNamedAsThat(t *testing.T) {
	core, k := withGear(t), newKept()
	laidOut(t, core, k)
	file := must[contract.File](t, core, k, "saveDeskFile", contract.DeskQuery{Desk: "d"}, nil).Content
	for says, change := range map[string][2]string{
		"newer":     {`"format":1,"id":"d"`, `"format":9,"stands":[],"id":"d"`},
		"Stellwerk": {`"things":[`, `"thinks":[],"things":[`},
	} {
		other := rewritten(t, file, func(manifest []byte) []byte {
			return bytes.Replace(manifest, []byte(change[0]), []byte(change[1]), 1)
		})
		if bytes.Equal(manifestOf(t, other), manifestOf(t, file)) {
			t.Fatalf("%s: nothing to change in %s", says, manifestOf(t, file))
		}
		_, err := do[contract.FileContent](t, core, newKept(), "readRackFile", contract.FileLook{}, map[string][]byte{"file": other})
		if kindOf(err) != contract.Invalid || !bytes.Contains([]byte(err.Error()), []byte(says)) {
			t.Errorf("%s: %v", says, err)
		}
	}
}

func TestGearOnlyANewerStellwerkKnowsIsNamedAsThat(t *testing.T) {
	core, k := withGear(t), newKept()
	laidOut(t, core, k)
	file := must[contract.File](t, core, k, "saveDeskFile", contract.DeskQuery{Desk: "d"}, nil).Content
	other := rewritten(t, file, func(manifest []byte) []byte {
		return bytes.Replace(manifest, []byte(octatrack), []byte("elektron/octatrack-mkiii"), 1)
	})
	_, err := do[contract.FileContent](t, core, newKept(), "readRackFile", contract.FileLook{}, map[string][]byte{"file": other})
	if kindOf(err) != contract.Invalid || !bytes.Contains([]byte(err.Error()), []byte("newer Stellwerk")) {
		t.Fatal(err)
	}
}

// patchWith is a saved patch with these cables to the desk.
func patchWith(updated string, away []planning.AwayCable) planning.SavedPatch {
	return planning.SavedPatch{
		ID: "patch-one", Name: "One", CreatedAt: "2026-01-01T00:00:00Z", UpdatedAt: updated,
		Patch: project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}, Modules: []planning.PatchedModule{},
		Away: away,
	}
}

func TestTheDeskCablesOfAPatchAreKeptBesideTheList(t *testing.T) {
	core, k := withGear(t), newKept()
	load(t, core, k, "")
	cables := []planning.AwayCable{{
		ID: "c", Jack: project.Endpoint{InstanceID: "vco", PortID: "out"},
		Far: planning.FarEnd{Thing: "ot", Gear: octatrack, Port: "in-a", Name: "Octatrack MKII"},
	}}
	save := func(k *kept, patch planning.SavedPatch) {
		t.Helper()
		listed := list(t, core, k)
		listed.Workspace.Patches = []planning.SavedPatch{patch}
		must[contract.PlanningState](t, core, k, "savePlanning", contract.PlanningSave{Workspace: listed.Workspace, Revision: listed.Revision}, nil)
	}
	shown := func(k *kept) []planning.AwayCable { return list(t, core, k).Workspace.Patches[0].Away }
	everything := func(k *kept) []byte {
		return must[contract.File](t, core, k, "saveEverything", contract.None{}, nil).Content
	}

	save(k, patchWith("2026-01-01T00:00:00Z", []planning.AwayCable{}))
	if got := shown(k); got == nil || len(got) != 0 {
		t.Errorf("saved with none on the desk, it says %#v", got)
	}
	if !bytes.Contains(manifestOf(t, everything(k)), []byte(`"format":1`)) {
		t.Error("without a cable to the desk the file opens in an older Stellwerk")
	}
	save(k, patchWith("2026-01-02T00:00:00Z", cables))
	if !jsonEqual(t, shown(k), cables) || bytes.Contains(k.records["list"], []byte(`"away"`)) {
		t.Errorf("shown %+v, listed %s", shown(k), k.records["list"])
	}
	file := everything(k)
	if !bytes.Contains(manifestOf(t, file), []byte(`"format":4`)) {
		t.Error("an older Stellwerk would leave the cables behind")
	}
	other := newKept()
	must[contract.None](t, core, other, "openEverything", struct{}{}, map[string][]byte{"archive": file})
	if !jsonEqual(t, shown(other), cables) {
		t.Errorf("from the file %+v", shown(other))
	}
	// An older Stellwerk saves the list as it reads it, without them.
	rewrite := func(change func(*planning.SavedPatch)) {
		t.Helper()
		var stored planning.PlanningWorkspace
		if err := json.Unmarshal(k.records["list"], &stored); err != nil {
			t.Fatal(err)
		}
		change(&stored.Patches[0])
		k.records["list"], _ = json.Marshal(stored)
	}
	rewrite(func(p *planning.SavedPatch) { p.Name = "Renamed" })
	if !jsonEqual(t, shown(k), cables) {
		t.Error("renamed by an older one, they are gone")
	}
	rewrite(func(p *planning.SavedPatch) { p.UpdatedAt = "2026-01-03T00:00:00Z" })
	if got := shown(k); got != nil {
		t.Errorf("they came back onto other cables: %+v", got)
	}
}
