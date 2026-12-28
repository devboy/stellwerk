// The two places a rack is kept have to behave alike: the files of the program, and the records of the browser. Every case
// here runs against both, through the operations of the contract.
package conformance_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"testing"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// host is one way of keeping what a user has.
type host interface {
	// call runs an operation with the request as it would arrive.
	call(operation string, params []byte) (any, error)
	// stored gives what is kept of "list", "rack" or "desk/<id>", and damage puts something else there.
	stored(t *testing.T, what string) []byte
	damage(t *testing.T, what string, with []byte)
	// reopen reads what is kept anew, as a start of the program would.
	reopen(t *testing.T)
}

// shippedGear is the gear the program ships with, which both hosts know as the program does.
func shippedGear(t *testing.T) gear.List {
	t.Helper()
	devices, err := data.Gear()
	if err != nil {
		t.Fatal(err)
	}
	return devices
}

var beginning = func() (lib library.Library, begin example.Beginning) {
	p := project.Blank()
	p.Definitions = []project.Definition{{ID: "maker/module", Manufacturer: "Maker", Model: "Module", HP: 8, PanelHeightMM: 128.5,
		Ports: []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{}}}
	p.Instances = []project.Instance{{ID: "one", DefinitionID: "maker/module", Status: "owned", Values: map[string]any{}}}
	p.Case.Banks = []project.Bank{{ID: "bank", Label: "Bank"}}
	p.Case.Rows = []project.Row{{ID: "row", BankID: "bank", Label: "Row", CapacityHP: 84, PitchMM: 133.35}}
	p.Case.Placements = []project.Placement{{InstanceID: "one", RowID: "row"}}
	rack, _ := library.Split(p, nil)
	one := example.Example{Name: "one", Racks: map[string]library.Rack{planning.RackID: rack}}
	return library.Library(p.Definitions), example.Beginning{New: one, Earlier: one}
}

// records is the browser: what an operation wrote is taken over only if it worked.
type records struct {
	core browser.Core
	kept map[string][]byte
}

func (r *records) Record(name string) ([]byte, error) { return r.kept[name], nil }
func (r *records) Names() ([]string, error)           { return slices.Collect(maps.Keys(r.kept)), nil }
func (r *records) Picture(string) ([]byte, error)     { return nil, fs.ErrNotExist }

func (r *records) call(operation string, params []byte) (any, error) {
	answer, changed, err := r.core.Call(context.Background(), operation, params, nil, r)
	if err != nil {
		return nil, err
	}
	for name, record := range changed.Records {
		if record == nil {
			delete(r.kept, name)
		} else {
			r.kept[name] = record
		}
	}
	return answer, nil
}

func (r *records) stored(_ *testing.T, what string) []byte       { return r.kept[what] }
func (r *records) damage(_ *testing.T, what string, with []byte) { r.kept[what] = with }

// reopen does nothing: the records are read anew by every call.
func (r *records) reopen(*testing.T) {}

// files is the program on a computer, composed as `cmd/stellwerk` composes it.
type files struct {
	dir     string
	devices gear.List
	api     app.App
}

func (f *files) path(what string) string {
	switch what {
	case "rack":
		return filepath.Join(f.dir, "project.json")
	case "list":
		return filepath.Join(f.dir, "planning", "workspace.json")
	}
	return filepath.Join(filestore.DesksIn(filepath.Join(f.dir, "planning")), filepath.Base(what)+".json")
}

// open composes the program over its folder, as at a start.
func (f *files) open(t *testing.T) {
	t.Helper()
	lib, _ := beginning()
	rack, err := filestore.OpenProject(f.path("rack"), "", lib)
	if err != nil {
		t.Fatal(err)
	}
	planned := filepath.Join(f.dir, "planning")
	desks := filestore.OpenDesks(filestore.DesksIn(planned))
	versions := filestore.OpenPlanning(planned, rack, lib, desks)
	f.api = app.New(app.Ports{Library: lib, Versions: versions, Desks: desks, Gear: f.devices, Rack: func(id string) (app.Rack, error) {
		if id == "" {
			return versions.Rack(), nil
		}
		document, err := versions.Document(id)
		if err != nil {
			return nil, err
		}
		return document, nil
	}})
}

func (f *files) call(operation string, params []byte) (any, error) {
	return contract.Dispatch(context.Background(), f.api, operation, params, nil)
}

func (f *files) reopen(t *testing.T) {
	t.Helper()
	f.open(t)
}

func (f *files) stored(t *testing.T, what string) []byte {
	t.Helper()
	data, err := os.ReadFile(f.path(what))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	return data
}

// damage also starts the program anew, where it can: what it already read it goes on working with.
func (f *files) damage(t *testing.T, what string, with []byte) {
	t.Helper()
	if err := errors.Join(os.MkdirAll(filepath.Dir(f.path(what)), 0o700), os.WriteFile(f.path(what), with, 0o600)); err != nil {
		t.Fatal(err)
	}
	// Without a rack it does not start at all; the running one meets the damage at its next save.
	if what != "rack" {
		f.open(t)
	}
}

var hosts = map[string]func(t *testing.T) host{
	"records": func(t *testing.T) host {
		lib, begin := beginning()
		return &records{core: browser.Core{Library: lib, Begin: begin, Gear: shippedGear(t)}, kept: map[string][]byte{}}
	},
	"files": func(t *testing.T) host {
		lib, begin := beginning()
		f := &files{dir: t.TempDir(), devices: shippedGear(t)}
		first := func(bool) (planning.Everything, error) { return begin.New.Everything(lib) }
		if err := filestore.Start(f.path("rack"), filepath.Join(f.dir, "planning"), first); err != nil {
			t.Fatal(err)
		}
		f.open(t)
		return f
	},
}

// each runs a case against every way of keeping.
func each(t *testing.T, check func(t *testing.T, h host)) {
	for name, open := range hosts {
		t.Run(name, func(t *testing.T) { check(t, open(t)) })
	}
}

func ask[Answer any](t *testing.T, h host, operation string, request any) (Answer, error) {
	t.Helper()
	params, err := json.Marshal(request)
	if err != nil {
		t.Fatal(err)
	}
	response, err := h.call(operation, params)
	answer, _ := response.(Answer)
	return answer, err
}

func must[Answer any](t *testing.T, h host, operation string, request any) Answer {
	t.Helper()
	answer, err := ask[Answer](t, h, operation, request)
	if err != nil {
		t.Fatalf("%s: %v", operation, err)
	}
	return answer
}

// refused says why an operation was not carried out, in the contract's words.
func refused(err error) contract.Kind {
	var known *contract.Error
	if errors.As(err, &known) {
		return known.Kind
	}
	return ""
}

func load(t *testing.T, h host, rack string) contract.RackState {
	t.Helper()
	return must[contract.RackState](t, h, "loadRack", contract.RackQuery{Rack: rack})
}

func list(t *testing.T, h host) contract.PlanningState {
	t.Helper()
	return must[contract.PlanningState](t, h, "loadPlanning", contract.None{})
}

func moved(state contract.RackState, rack string, xHP float64) contract.RackSave {
	p := state.Project
	p.Case.Placements = []project.Placement{{InstanceID: "one", RowID: "row", XHP: xHP}}
	return contract.RackSave{Rack: rack, Revision: state.Revision, Project: p}
}

func copied(t *testing.T, h host, name string) string {
	t.Helper()
	added := must[contract.PlanningState](t, h, "addVersion", contract.VersionCopy{FromID: planning.RackID, Name: name, Revision: list(t, h).Revision})
	return added.Workspace.Versions[len(added.Workspace.Versions)-1].ID
}

func TestASaveNeedsTheRevisionItStartedFrom(t *testing.T) {
	each(t, func(t *testing.T, h host) {
		start := load(t, h, "")
		saved := must[contract.RackState](t, h, "saveRack", moved(start, "", 4))
		if saved.Revision == start.Revision {
			t.Fatal("another rack goes by the same revision")
		}
		if _, err := ask[contract.RackState](t, h, "saveRack", moved(start, "", 8)); refused(err) != contract.Conflict {
			t.Fatalf("a save from an old state was accepted: %v", err)
		}
		if now := load(t, h, ""); now.Revision != saved.Revision || now.Project.Case.Placements[0].XHP != 4 {
			t.Fatalf("%+v", now.Project.Case.Placements)
		}
		must[contract.RackState](t, h, "saveRack", moved(saved, "", 12))
	})
}

func TestTheListHoldsVersionsWithRacksOfTheirOwn(t *testing.T) {
	each(t, func(t *testing.T, h host) {
		before := list(t, h)
		idea := copied(t, h, "Idea")
		must[contract.RackState](t, h, "saveRack", moved(load(t, h, idea), idea, 30))
		if load(t, h, idea).Project.Case.Placements[0].XHP != 30 || load(t, h, "").Project.Case.Placements[0].XHP != 0 {
			t.Fatal("a version and the rack are not apart")
		}
		if now := list(t, h); len(now.Workspace.Versions) != len(before.Workspace.Versions)+1 {
			t.Fatalf("%+v", now.Workspace.Versions)
		}
		if _, err := ask[contract.PlanningState](t, h, "savePlanning", contract.PlanningSave{Revision: before.Revision, Workspace: before.Workspace}); refused(err) != contract.Conflict {
			t.Fatalf("an outdated list was written: %v", err)
		}
		if _, err := ask[contract.PlanningState](t, h, "addVersion", contract.VersionCopy{FromID: planning.RackID, Name: "Late", Revision: before.Revision}); refused(err) != contract.Conflict {
			t.Fatalf("a version was added to an outdated list: %v", err)
		}
	})
}

// twoRacks puts the rack and a second one side by side: a rack alone is no desk yet, and nothing is kept of it.
func twoRacks(t *testing.T, h host) []desk.DeskOp {
	t.Helper()
	put := func(thing, rack string, x int) desk.DeskOp {
		return desk.DeskOp{Put: &desk.PutThing{Thing: desk.Thing{ID: thing, Rack: rack, Place: desk.Place{X: x}}}}
	}
	return []desk.DeskOp{put("left", planning.RackID, 0), put("right", copied(t, h, "Second"), 100)}
}

func TestADeskNeedsTheRevisionItStartedFrom(t *testing.T) {
	each(t, func(t *testing.T, h host) {
		put := twoRacks(t, h)
		made := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Ops: put})
		if _, err := ask[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Ops: put}); refused(err) != contract.Conflict {
			t.Fatalf("a change from an old state was accepted: %v", err)
		}
		kept := must[contract.DeskList](t, h, "loadDesks", contract.None{})
		if len(kept.Desks) != 1 || kept.Desks[0].Revision != made.Revision {
			t.Fatalf("%+v", kept)
		}
	})
}

// A desk of gear only is kept from its first device, and a rack can come to it later.
func TestADeskOfGearOnlyIsKeptChangedEmptiedAndBroughtBack(t *testing.T) {
	const box, bee = "1010music/blackbox", "1010music/bluebox"
	each(t, func(t *testing.T, h host) {
		listed := func() []contract.DeskState {
			t.Helper()
			return must[contract.DeskList](t, h, "loadDesks", contract.None{}).Desks
		}
		put := func(thing desk.Thing) desk.DeskOp { return desk.DeskOp{Put: &desk.PutThing{Thing: thing}} }
		cable := desk.DeskCable{ID: "link", From: desk.DeskEnd{Thing: "box", Port: "out1"}, To: desk.DeskEnd{Thing: "bee", Port: "in1"}}

		first := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Ops: []desk.DeskOp{put(desk.Thing{ID: "box", Gear: box})}})
		if kept := listed(); len(kept) != 1 || kept[0].Revision != first.Revision {
			t.Fatalf("%+v", kept)
		}
		h.reopen(t)
		if kept := listed(); len(kept) != 1 || kept[0].Revision != first.Revision {
			t.Fatalf("after a fresh read: %+v", kept)
		}

		second := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: first.Revision, Ops: []desk.DeskOp{
			put(desk.Thing{ID: "bee", Gear: bee}),
			{Connect: &desk.ConnectCable{Cable: cable}},
		}})
		if kept := listed(); len(kept) != 1 || kept[0].Revision != second.Revision || len(kept[0].Desk.Things) != 2 || len(kept[0].Desk.Cables) != 1 {
			t.Fatalf("%+v", kept)
		}

		gone := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "three", Desk: "d", Base: second.Revision, Ops: []desk.DeskOp{
			{TakeAway: &desk.TakeAway{Thing: "box"}},
		}})
		emptied := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "four", Desk: "d", Base: gone.Revision, Ops: []desk.DeskOp{
			{TakeAway: &desk.TakeAway{Thing: "bee"}},
		}})
		if kept := listed(); len(kept) != 0 {
			t.Fatalf("an emptied desk is still kept: %+v", kept)
		}

		back := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "five", Desk: "d", Base: emptied.Revision, Ops: emptied.Back})
		whole := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "six", Desk: "d", Base: back.Revision, Ops: gone.Back})
		if whole.Revision != second.Revision || !reflect.DeepEqual(whole.Desk, second.Desk) {
			t.Fatalf("brought back %+v, made %+v", whole.Desk, second.Desk)
		}

		racked := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "seven", Desk: "d", Base: whole.Revision, Ops: []desk.DeskOp{
			put(desk.Thing{ID: "left", Rack: planning.RackID}),
		}})
		if kept := listed(); len(kept) != 1 || kept[0].Desk.ID != "d" || kept[0].Revision != racked.Revision {
			t.Fatalf("a rack taken later: %+v", kept)
		}
	})
}

func TestANameIsReasonEnoughToKeepADesk(t *testing.T) {
	alone := desk.DeskOp{Put: &desk.PutThing{Thing: desk.Thing{ID: "left", Rack: planning.RackID}}}
	named := desk.DeskOp{Rename: &desk.RenameDesk{Name: "Studio"}}
	for says, ops := range map[string][]desk.DeskOp{"a rack alone": {alone, named}, "nothing on it": {named}} {
		t.Run(says, func(t *testing.T) {
			each(t, func(t *testing.T, h host) {
				made := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Ops: ops})
				h.reopen(t)
				kept := must[contract.DeskList](t, h, "loadDesks", contract.None{})
				if made.Revision == "" || len(kept.Desks) != 1 || kept.Desks[0].Revision != made.Revision || kept.Desks[0].Desk.Name != "Studio" {
					t.Fatalf("%+v, %+v", made, kept)
				}
				gone := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: made.Revision,
					Ops: []desk.DeskOp{{Rename: &desk.RenameDesk{}}}})
				h.reopen(t)
				if kept := must[contract.DeskList](t, h, "loadDesks", contract.None{}); gone.Revision != "" || len(kept.Desks) != 0 || len(kept.Damaged) != 0 {
					t.Fatalf("a desk without its name is still kept: %+v, %+v", gone, kept)
				}
				again := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "three", Desk: "d", Ops: gone.Back})
				if again.Revision != made.Revision {
					t.Fatalf("Undo does not bring it back: %+v", again)
				}
			})
		})
	}
}

func TestADamagedListIsNeverWrittenOver(t *testing.T) {
	each(t, func(t *testing.T, h host) {
		copied(t, h, "Idea")
		h.damage(t, "list", []byte("{"))
		if _, err := ask[contract.PlanningState](t, h, "loadPlanning", contract.None{}); refused(err) != contract.Damaged {
			t.Fatalf("%v", err)
		}
		if _, err := ask[contract.PlanningState](t, h, "addVersion", contract.VersionCopy{FromID: planning.RackID, Name: "More"}); err == nil {
			t.Fatal("a version was added to a damaged list")
		}
		// The rack itself stays usable beside it.
		must[contract.RackState](t, h, "saveRack", moved(load(t, h, ""), "", 4))
		if !bytes.Equal(h.stored(t, "list"), []byte("{")) {
			t.Fatalf("the damaged list was written over: %s", h.stored(t, "list"))
		}
		restored := must[contract.PlanningState](t, h, "restorePlanning", contract.None{})
		if len(restored.Workspace.Versions) != 2 {
			t.Fatalf("%+v", restored.Workspace.Versions)
		}
	})
}

func TestADamagedDeskIsNeverWrittenOver(t *testing.T) {
	each(t, func(t *testing.T, h host) {
		put := twoRacks(t, h)
		made := must[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Ops: put})
		h.damage(t, "desk/d", []byte("{"))
		if kept := must[contract.DeskList](t, h, "loadDesks", contract.None{}); len(kept.Desks) != 0 || len(kept.Damaged) != 1 {
			t.Fatalf("%+v", kept)
		}
		if _, err := ask[contract.ChangedDesk](t, h, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: made.Revision, Ops: put}); refused(err) != contract.Damaged {
			t.Fatalf("%v", err)
		}
		if !bytes.Equal(h.stored(t, "desk/d"), []byte("{")) {
			t.Fatalf("the damaged desk was written over: %s", h.stored(t, "desk/d"))
		}
	})
}

func TestADamagedRackIsNeverWrittenOver(t *testing.T) {
	each(t, func(t *testing.T, h host) {
		start := load(t, h, "")
		h.damage(t, "rack", []byte("{"))
		if _, err := ask[contract.RackState](t, h, "saveRack", moved(start, "", 4)); err == nil {
			t.Fatal("a damaged rack was saved over")
		}
		if !bytes.Equal(h.stored(t, "rack"), []byte("{")) {
			t.Fatalf("the damaged rack was written over: %s", h.stored(t, "rack"))
		}
	})
}
