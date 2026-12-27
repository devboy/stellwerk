package browser_test

import (
	"testing"

	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
)

// A rack is renamed in the list. Whatever way it leaves by, it arrives elsewhere under that name.
func TestARackKeepsItsNameOnEveryWay(t *testing.T) {
	core, k := begins(t), newKept()
	renamed := list(t, core, k)
	renamed.Workspace.Versions[0].Name = "Dominic"
	must[contract.PlanningState](t, core, k, "savePlanning", contract.PlanningSave{Revision: renamed.Revision, Workspace: renamed.Workspace}, nil)

	read := func(core browser.Core, code string) contract.LinkedRack {
		return must[contract.LinkedRack](t, core, newKept(), "readLink", contract.LinkCode{Code: code}, nil)
	}
	link := func(order contract.LinkOrder) string {
		return must[contract.Link](t, core, k, "makeLink", order, nil).Code
	}
	file := func(operation string, request any) []byte {
		return must[contract.File](t, core, k, operation, request, nil).Content
	}
	first := func(state contract.PlanningState) string {
		versions := state.Workspace.Versions
		return versions[len(versions)-1].Name
	}
	for way, name := range map[string]string{
		"a link to the rack":      read(core, link(contract.LinkOrder{})).Project.Name,
		"a link by the rack's id": read(core, link(contract.LinkOrder{Rack: planning.RackID})).Project.Name,
		"a link to the desk":      read(core, link(contract.LinkOrder{Desk: "d"})).Project.Name,
		"a link made one's own": first(must[contract.PlanningState](t, core, newKept(), "addVersion",
			contract.VersionCopy{Link: link(contract.LinkOrder{}), Revision: list(t, core, newKept()).Revision}, nil)),
		"a rack file":    first(open(t, core, newKept(), file("saveRackFile", contract.RackQuery{Rack: planning.RackID}), contract.OpenNew, "")),
		"a project file": first(open(t, core, newKept(), file("exportRack", contract.RackQuery{}), contract.OpenNew, "")),
		"a desk file": first(must[contract.PlanningState](t, core, newKept(), "openRackFile",
			contract.FileOpening{Revision: list(t, core, newKept()).Revision, As: contract.OpenNew, Member: planning.RackID},
			map[string][]byte{"file": file("saveDeskFile", contract.DeskQuery{Desk: "d"})})),
	} {
		if name != "Dominic" {
			t.Errorf("%s calls it %q", way, name)
		}
	}
}

// Who began with an example finds the rack under its own name, also once it is theirs.
func TestTheRackOfAnExampleIsCalledAsItSays(t *testing.T) {
	core, k := begins(t), newKept()
	check := func(when string) {
		t.Helper()
		if inList, itself := list(t, core, k).Workspace.Versions[0].Name, load(t, core, k, "").Project.Name; inList != "New" || itself != "New" {
			t.Errorf("%s the list calls it %q and the rack itself %q", when, inList, itself)
		}
	}
	check("at first")
	must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "one", Desk: "other", Ops: put(desk.Thing{ID: "ot", Gear: octatrack})}, nil)
	check("once kept")
}
