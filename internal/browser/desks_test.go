package browser_test

import (
	"maps"
	"testing"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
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
