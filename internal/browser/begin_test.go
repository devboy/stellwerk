package browser_test

import (
	"testing"

	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
)

func called(from library.Rack, name string) library.Rack {
	from.Name = name
	return from
}

// begins is a site that begins with two racks on a desk, and once began with one rack alone.
func begins(t *testing.T) browser.Core {
	core := withGear(t)
	earlier := core.Begin.Earlier
	rack := earlier.Racks[planning.RackID]
	table := desk.Empty("d")
	table.Things = []desk.Thing{
		{ID: "left", Rack: planning.RackID},
		{ID: "right", Rack: "second", Place: desk.Place{X: 40}},
		{ID: "ot", Gear: octatrack, Place: desk.Place{X: 80}},
	}
	core.Begin.New = example.Example{Name: "two", Names: map[string]string{planning.RackID: "Mine"}, Desk: &table,
		Racks: map[string]library.Rack{planning.RackID: called(rack, "New"), "second": called(rack, "Second")}}
	core.Begin.Earlier.Racks = map[string]library.Rack{planning.RackID: called(rack, "Earlier")}
	return core
}

func TestANewUserFindsTheWholeExample(t *testing.T) {
	core, k := begins(t), newKept()
	if got := load(t, core, k, "").Project.Name; got != "New" {
		t.Errorf("the rack is %q", got)
	}
	if got := load(t, core, k, "second").Project.Name; got != "Second" {
		t.Errorf("the second rack is %q", got)
	}
	versions := list(t, core, k).Workspace.Versions
	if len(versions) != 2 || versions[0].Name != "Mine" || versions[1].Name != "Second" {
		t.Errorf("the list is %+v", versions)
	}
	desks := must[contract.DeskList](t, core, k, "loadDesks", contract.None{}, nil)
	if len(desks.Desks) != 1 || len(desks.Desks[0].Desk.Things) != 3 {
		t.Errorf("the desk is %+v", desks)
	}
	if len(k.records) != 0 {
		t.Error("looking kept something")
	}
}

func TestTheFirstChangeKeepsTheExampleWhateverTheSiteBeginsWithLater(t *testing.T) {
	core, k := begins(t), newKept()
	before, planned := load(t, core, k, ""), list(t, core, k)
	base := must[contract.DeskList](t, core, k, "loadDesks", contract.None{}, nil).Desks[0].Revision
	must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "one", Desk: "d", Base: base, Ops: put(desk.Thing{ID: "ot2", Gear: octatrack, Place: desk.Place{X: 120}})}, nil)

	core.Begin = example.Beginning{New: core.Begin.Earlier, Earlier: core.Begin.Earlier}
	if after := load(t, core, k, ""); after.Project.Name != "New" || after.Revision != before.Revision {
		t.Errorf("the rack is %q now", after.Project.Name)
	}
	if after := list(t, core, k); after.Revision != planned.Revision {
		t.Error("the list is another one")
	}
	if desks := must[contract.DeskList](t, core, k, "loadDesks", contract.None{}, nil); len(desks.Desks[0].Desk.Things) != 4 {
		t.Errorf("the desk is %+v", desks)
	}
}

// Before examples were kept, a desk or a list could be saved without the rack.
func TestWhoeverHasKeptSomethingWithoutARackFindsTheEarlierOne(t *testing.T) {
	site := begins(t)
	before := site
	before.Begin.New = site.Begin.Earlier
	k := newKept()
	made := must[contract.ChangedDesk](t, before, k, "changeDesk", desk.DeskChange{ID: "one", Desk: "own", Ops: put(desk.Thing{ID: "ot", Gear: octatrack})}, nil)
	delete(k.records, "rack")

	if got := load(t, site, k, "").Project.Name; got != "Earlier" {
		t.Errorf("their rack became %q", got)
	}
	desks := must[contract.DeskList](t, site, k, "loadDesks", contract.None{}, nil)
	if len(desks.Desks) != 1 || desks.Desks[0].Revision != made.Revision {
		t.Errorf("their desk is %+v", desks)
	}
}
