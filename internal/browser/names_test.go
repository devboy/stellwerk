package browser_test

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// A rack is renamed in the list. Whatever way it leaves by, it arrives elsewhere under that name.
func TestARackKeepsItsNameOnEveryWay(t *testing.T) {
	core, k := begins(t), newKept()
	renamed := list(t, core, k)
	renamed.Workspace.Versions[0].Name = "Renamed"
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
		if name != "Renamed" {
			t.Errorf("%s calls it %q", way, name)
		}
	}
}

// Who began with an example finds the rack under its own name, also once it is theirs.
func TestTheRackOfAnExampleIsCalledAsItSays(t *testing.T) {
	core, k := begins(t), newKept()
	check := func(when string) {
		t.Helper()
		if inList, itself := list(t, core, k).Workspace.Versions[0].Name, load(t, core, k, "").Name; inList != "New" || itself != "New" {
			t.Errorf("%s the list calls it %q and the rack itself %q", when, inList, itself)
		}
	}
	check("at first")
	must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "one", Desk: "other", Ops: put(desk.Thing{ID: "ot", Gear: octatrack})}, nil)
	check("once kept")
}

// The app gets a rack without a name in it, so that nothing can show another one than the list has.
func TestNoAnswerSaysTheNameOfARackASecondTime(t *testing.T) {
	core, k := begins(t), newKept()
	state := load(t, core, k, "")
	renamed := list(t, core, k)
	renamed.Workspace.Versions[0].Name = "Renamed"
	must[contract.PlanningState](t, core, k, "savePlanning", contract.PlanningSave{Revision: renamed.Revision, Workspace: renamed.Workspace}, nil)

	save := moved(state, 4)
	save.Project.Name = "What an older page still says"
	saved := must[contract.RackState](t, core, k, "saveRack", save, nil)
	file := must[contract.File](t, core, k, "saveRackFile", contract.RackQuery{Rack: planning.RackID}, nil).Content
	// Back to where the rack was, so that the file has something to give.
	must[contract.RackState](t, core, k, "saveRack", moved(saved, 8), nil)

	loaded := load(t, core, k, "")
	for _, answer := range []contract.RackState{saved, loaded} {
		if answer.Name != "Renamed" {
			t.Errorf("the rack is called %q", answer.Name)
		}
	}
	taken := read(t, core, k, file).Taken
	if taken == nil {
		t.Fatal("the file gives nothing")
	}
	sheet := must[contract.RackPreview](t, core, k, "buildRackSheet", contract.RackSheetBuild{Case: loaded.Project.Case,
		CSV: "ModulesRack.row,ModulesRack.col,Module.name,Module.te\n1,1,Module,8\n"}, nil)
	said := map[string]project.Project{
		"loadRack": loaded.Project, "saveRack": saved.Project, "readRackFile": *taken, "buildRackSheet": sheet.Project,
	}
	for operation, p := range said {
		if p.Name != "" {
			t.Errorf("%s says %q", operation, p.Name)
		}
	}

	// What these answer is either no rack of the list or tried elsewhere.
	apart := map[string]string{
		"readLink":       "a rack of somebody else, which has no other name",
		"importModules":  "tried with the bundles of internal/httpapi",
		"loadLockedRack": "the same function as loadRack",
	}
	holds := reflect.TypeFor[project.Project]()
	for _, operation := range contract.Operations {
		if _, tried := said[operation.Name]; !tried && apart[operation.Name] == "" && contains(operation.Response, holds, map[reflect.Type]bool{}) {
			t.Errorf("%s answers with a rack too: say here that it leaves out the name", operation.Name)
		}
	}

	var stored browser.State
	if err := json.Unmarshal(k.records["rack"], &stored); err != nil || stored.Rack.Name != "Renamed" {
		t.Errorf("what is stored says %q for older readers, %v", stored.Rack.Name, err)
	}
}

func contains(in, wanted reflect.Type, seen map[reflect.Type]bool) bool {
	if in == wanted {
		return true
	}
	if seen[in] {
		return false
	}
	seen[in] = true
	switch in.Kind() {
	case reflect.Pointer, reflect.Slice, reflect.Map, reflect.Array:
		return contains(in.Elem(), wanted, seen)
	case reflect.Struct:
		for i := range in.NumField() {
			if contains(in.Field(i).Type, wanted, seen) {
				return true
			}
		}
	}
	return false
}
