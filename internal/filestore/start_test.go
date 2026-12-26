package filestore

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

func beginning(names ...string) planning.Everything {
	begin := planning.Everything{Workspace: planning.NewWorkspace(), Racks: map[string]project.Project{}}
	for i, name := range names {
		p := project.Blank()
		p.Name = name
		id := planning.RackID
		if i > 0 {
			id = "second"
			begin.Workspace.Versions = append(begin.Workspace.Versions, planning.RackVersion{ID: id, Name: name})
			table := desk.Empty("d")
			table.Things = []desk.Thing{{ID: "a", Rack: planning.RackID}, {ID: "b", Rack: id, Place: desk.Place{X: 40}}}
			begin.Desks = []desk.Desk{table}
		}
		begin.Racks[id] = p
	}
	return begin
}

func TestANewFolderHoldsWhatPeopleBeginWith(t *testing.T) {
	dir := t.TempDir()
	path, planned := filepath.Join(dir, "project.json"), filepath.Join(dir, "planning")
	var kept bool
	first := func(k bool) (planning.Everything, error) { kept = k; return beginning("One", "Two"), nil }
	if err := Start(path, planned, first); err != nil || kept {
		t.Fatal(err, kept)
	}
	rack, err := OpenProject(path, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	all, err := OpenPlanning(planned, rack, nil, OpenDesks(DesksIn(planned))).Everything()
	if err != nil {
		t.Fatal(err)
	}
	if all.Racks[planning.RackID].Name != "One" || all.Racks["second"].Name != "Two" || len(all.Workspace.Versions) != 2 || len(all.Desks) != 1 {
		t.Errorf("%+v", all)
	}
	never := func(bool) (planning.Everything, error) {
		t.Error("it started again")
		return planning.Everything{}, nil
	}
	if err := Start(path, planned, never); err != nil {
		t.Error(err)
	}
}

func TestAFolderWithPlansGetsOnlyARack(t *testing.T) {
	dir := t.TempDir()
	path, planned := filepath.Join(dir, "project.json"), filepath.Join(dir, "planning")
	if err := os.MkdirAll(DesksIn(planned), 0o755); err != nil {
		t.Fatal(err)
	}
	var kept bool
	if err := Start(path, planned, func(k bool) (planning.Everything, error) { kept = k; return beginning("One", "Two"), nil }); err != nil || !kept {
		t.Fatal(err, kept)
	}
	if _, err := os.Stat(filepath.Join(planned, "versions")); !os.IsNotExist(err) {
		t.Error("something was put among their plans")
	}
	if _, err := os.Stat(path); err != nil {
		t.Error(err)
	}
}
