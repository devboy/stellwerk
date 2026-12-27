package planning_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/httpapi"
	. "github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

func rackProject() project.Project {
	port := func(id string) project.Port { return project.Port{ID: id, Label: id, Direction: "both"} }
	return project.Project{
		Version: 1, Name: "Test",
		Definitions: []project.Definition{{ID: "def", Manufacturer: "Maker", Model: "Model", HP: 8, PanelHeightMM: 128.5,
			Ports: []project.Port{port("in"), port("out")}, Controls: []project.Control{{ID: "level", Label: "Level", Kind: "knob"}}, Sources: []project.Source{}}},
		Instances: []project.Instance{
			{ID: "a", DefinitionID: "def", Status: "owned", Values: map[string]any{"level": 0.25}, Settings: map[string]any{"mode": "AD"}, Notes: "häng <tight> & 🎛"},
			{ID: "b", DefinitionID: "def", Status: "owned", Values: map[string]any{}}},
		Case: project.Case{Name: "Case", GeometryConfidence: "test", Banks: []project.Bank{{ID: "bank", Label: "Bank"}},
			Rows:       []project.Row{{ID: "row", BankID: "bank", Label: "Row", CapacityHP: 84, PitchMM: 133.35}},
			Placements: []project.Placement{{InstanceID: "a", RowID: "row", XHP: 0}, {InstanceID: "b", RowID: "row", XHP: 8}}, SourceNotes: []string{}},
		Patch: project.Patch{Connections: []project.Connection{{ID: "c1", From: project.Endpoint{InstanceID: "a", PortID: "out"}, To: project.Endpoint{InstanceID: "b", PortID: "in"}, Color: "#fff", Annotation: "note"}}, Paths: []project.Path{}},
	}
}

type folder struct{ dir string }

func newFolder(t *testing.T) folder {
	t.Helper()
	f := folder{t.TempDir()}
	data, _ := json.MarshalIndent(rackProject(), "", "  ")
	if err := os.WriteFile(filepath.Join(f.dir, "project.json"), data, 0600); err != nil {
		t.Fatal(err)
	}
	return f
}

// start opens the folder as the server does, so calling it again is a restart.
func (f folder) start(t *testing.T) *Store {
	t.Helper()
	rack, err := filestore.OpenProject(filepath.Join(f.dir, "project.json"), "", nil)
	if err != nil {
		t.Fatal(err)
	}
	return filestore.OpenPlanning(filepath.Join(f.dir, "planning"), rack, nil, filestore.OpenDesks(filepath.Join(f.dir, "planning", "desks")))
}

func (f folder) read(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(f.dir, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func list(t *testing.T, s *Store) (PlanningWorkspace, string) {
	t.Helper()
	workspace, revision, err := s.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	return workspace, revision
}

func copyRack(t *testing.T, s *Store, name string) string {
	t.Helper()
	_, revision := list(t, s)
	workspace, _, err := s.Copy(RackID, name, revision)
	if err != nil {
		t.Fatal(err)
	}
	return workspace.Versions[len(workspace.Versions)-1].ID
}

func move(t *testing.T, s *Store, id string, xHP float64) error {
	t.Helper()
	document, err := s.Document(id)
	if err != nil {
		t.Fatal(err)
	}
	p, _, revision, _ := document.Snapshot()
	p.Case.Placements = append([]project.Placement{}, p.Case.Placements...)
	p.Case.Placements[1].XHP = xHP
	_, _, err = document.SaveIfMatch(p, revision)
	return err
}

func TestTheFirstVersionIsCalledAsTheRack(t *testing.T) {
	workspace, _ := list(t, newFolder(t).start(t))
	if name := workspace.Versions[0].Name; name != "Test" {
		t.Fatalf("the first version is called %q", name)
	}
}

func TestVersionsStartAsExactCopiesAndStayApart(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	before := f.read(t, "project.json")
	id := copyRack(t, s, "../ünd / 🎛")
	if f.read(t, "planning/versions/"+id+".json") != before {
		t.Fatal("the copy differs from the rack")
	}
	if err := move(t, s, id, 40); err != nil {
		t.Fatal(err)
	}
	if f.read(t, "project.json") != before {
		t.Fatal("changing the copy changed the rack")
	}
	document, err := f.start(t).Document(id)
	if err != nil {
		t.Fatal(err)
	}
	if p, _, _, _ := document.Snapshot(); p.Case.Placements[1].XHP != 40 {
		t.Fatal("the change is gone after a restart")
	}
}

func TestOutdatedWritesAreRefused(t *testing.T) {
	s := newFolder(t).start(t)
	workspace, old := list(t, s)
	id := copyRack(t, s, "Idea")
	var conflict *ConflictError
	if _, _, err := s.Copy(RackID, "Second", old); !errors.As(err, &conflict) {
		t.Fatalf("outdated copy: %v", err)
	}
	if _, _, err := s.Replace(workspace, old); !errors.As(err, &conflict) {
		t.Fatalf("outdated list: %v", err)
	}
	rack, _ := s.Document(RackID)
	idea, _ := s.Document(id)
	p, _, rackRevision, _ := rack.Snapshot()
	var outdated *project.RevisionConflictError
	if _, _, err := idea.SaveIfMatch(p, rackRevision); !errors.As(err, &outdated) {
		t.Fatalf("a save based on the rack reached the idea: %v", err)
	}
}

func TestARealRackChangedByAnotherProgramIsNoticed(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	next, revision := list(t, s)
	next.RealRack = &RealRack{VersionID: RackID}
	if _, _, err := s.Replace(next, revision); err != nil {
		t.Fatal(err)
	}
	differs := func() bool {
		workspace, _ := list(t, f.start(t))
		return workspace.RealRack.ChangedOutside
	}
	if differs() {
		t.Fatal("reported without a change")
	}
	older, _ := filestore.OpenProject(filepath.Join(f.dir, "project.json"), "", nil)
	p, _, _, _ := older.Snapshot()
	p.Patch.Connections = []project.Connection{}
	if err := save(older, p); err != nil {
		t.Fatal(err)
	}
	if differs() {
		t.Fatal("taking a cable out counts as rebuilding")
	}
	p.Case.Placements = []project.Placement{{InstanceID: "a", RowID: "row", XHP: 20}, p.Case.Placements[1]}
	if err := save(older, p); err != nil {
		t.Fatal(err)
	}
	if !differs() {
		t.Fatal("not noticed")
	}
	if locked, err := f.start(t).AsLocked(); err != nil || locked.Case.Placements[0].XHP != 0 {
		t.Fatalf("the rack as it was locked is not there to compare with: %v", err)
	}
	s = f.start(t)
	next, revision = list(t, s)
	next.RealRack = &RealRack{VersionID: RackID}
	if _, _, err := s.Replace(next, revision); err != nil {
		t.Fatal(err)
	}
	if !differs() {
		t.Fatal("a save of the list has silently accepted the change")
	}
}

func TestADeletedVersionIsNotChangedUntilItIsBack(t *testing.T) {
	f := newFolder(t)
	s, other := f.start(t), f.start(t)
	id := copyRack(t, s, "Idea")
	mark := func(deletedAt string) {
		next, revision := list(t, other)
		next.Versions = append([]RackVersion{}, next.Versions...)
		next.Versions[1].DeletedAt = deletedAt
		if _, _, err := other.Replace(next, revision); err != nil {
			t.Fatal(err)
		}
	}
	mark("2026-12-25T05:00:00Z")
	if err := move(t, s, id, 30); !errors.Is(err, ErrDeleted) {
		t.Fatalf("a deleted version accepted a change: %v", err)
	}
	mark("")
	if err := move(t, s, id, 30); err != nil {
		t.Fatal(err)
	}
}

func TestTwoServersOnOneFolderDoNotOverwriteEachOther(t *testing.T) {
	f := newFolder(t)
	first, second := f.start(t), f.start(t)
	_, outdated := list(t, second)
	idea := copyRack(t, first, "Idea")
	var conflict *ConflictError
	if _, _, err := second.Copy(RackID, "Other", outdated); !errors.As(err, &conflict) {
		t.Fatalf("outdated list accepted: %v", err)
	}
	copyRack(t, second, "Other")
	if workspace, _ := list(t, first); len(workspace.Versions) != 3 {
		t.Fatalf("got %+v", workspace.Versions)
	}
	for _, id := range []string{RackID, idea} {
		stale, _ := second.Document(id)
		p, _, revision, _ := stale.Snapshot()
		if err := move(t, first, id, 30); err != nil {
			t.Fatal(err)
		}
		var outdated *project.RevisionConflictError
		if _, _, err := stale.SaveIfMatch(p, revision); !errors.As(err, &outdated) {
			t.Fatalf("%s: an outdated save got through: %v", id, err)
		}
	}
}

func TestNothingCanDropOutOfTheList(t *testing.T) {
	s := newFolder(t).start(t)
	copyRack(t, s, "Idea")
	current, revision := list(t, s)
	refused := func(name string, change func(*PlanningWorkspace)) {
		t.Helper()
		next := current
		next.Versions = append([]RackVersion{}, current.Versions...)
		next.Patches = append([]SavedPatch{}, current.Patches...)
		change(&next)
		var invalid *InvalidError
		if _, _, err := s.Replace(next, revision); !errors.As(err, &invalid) {
			t.Errorf("%s: %v", name, err)
		}
	}
	refused("dropped version", func(w *PlanningWorkspace) { w.Versions = w.Versions[:1] })
	refused("every rack deleted", func(w *PlanningWorkspace) {
		for i := range w.Versions {
			w.Versions[i].DeletedAt = "now"
		}
	})
	refused("nameless version", func(w *PlanningWorkspace) { w.Versions[1].Name = " " })
	refused("deleted real rack", func(w *PlanningWorkspace) {
		w.Versions[1].DeletedAt, w.RealRack = "now", &RealRack{VersionID: w.Versions[1].ID}
	})
	refused("path as patch id", func(w *PlanningWorkspace) {
		w.Patches = append(w.Patches, SavedPatch{ID: "../x", Name: "x", Patch: project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}, Modules: []PatchedModule{}})
	})
}

func TestLockedRealRackCanBePatchedButNotRebuilt(t *testing.T) {
	s := newFolder(t).start(t)
	mark := func(real *RealRack) {
		t.Helper()
		next, revision := list(t, s)
		next.RealRack = real
		if _, _, err := s.Replace(next, revision); err != nil {
			t.Fatal(err)
		}
	}
	mark(&RealRack{VersionID: RackID})
	var invalid *project.InvalidProjectError
	if err := move(t, s, RackID, 30); !errors.As(err, &invalid) {
		t.Fatalf("locked rack accepted a move: %v", err)
	}
	wider, _, unchanged, _ := s.Rack().Snapshot()
	wider.Definitions = append([]project.Definition{}, wider.Definitions...)
	wider.Definitions[0].HP = 6
	if _, _, err := s.Rack().SaveIfMatch(wider, unchanged); !errors.As(err, &invalid) {
		t.Fatalf("locked rack accepted another module width: %v", err)
	}
	p, _, revision, _ := s.Rack().Snapshot()
	p.Patch.Connections = []project.Connection{}
	p.Instances = append([]project.Instance{}, p.Instances...)
	p.Instances[0].Values, p.Instances[0].Notes = map[string]any{"level": 0.5}, "Turned up"
	if _, _, err := s.Rack().SaveIfMatch(p, revision); err != nil {
		t.Fatalf("locked rack refused patching: %v", err)
	}
	mark(&RealRack{VersionID: RackID, Unlocked: true})
	if err := move(t, s, RackID, 30); err != nil {
		t.Fatal(err)
	}

	// An agreed change can be undone and redone while the rack is locked again. Anything else stays refused.
	mark(&RealRack{VersionID: RackID})
	before := p.Case.Placements[1].XHP
	undoAndRedo := func() {
		for _, xHP := range []float64{before, 30, before} {
			if err := move(t, s, RackID, xHP); err != nil {
				t.Fatalf("undo or redo to HP %v refused: %v", xHP, err)
			}
			if now, _ := list(t, s); now.RealRack.ChangedOutside {
				t.Fatal("undo counts as a change by another program")
			}
		}
	}
	undoAndRedo()
	// The same change once more, now that it was undone.
	mark(&RealRack{VersionID: RackID, Unlocked: true})
	if err := move(t, s, RackID, 30); err != nil {
		t.Fatal(err)
	}
	mark(&RealRack{VersionID: RackID})
	undoAndRedo()
	if err := move(t, s, RackID, 50); !errors.As(err, &invalid) {
		t.Fatalf("locked rack accepted another move: %v", err)
	}
}

func TestLockingAndSavingOnTwoServersNeverBothWin(t *testing.T) {
	for range 40 {
		f := newFolder(t)
		first, second := f.start(t), f.start(t)
		next, revision := list(t, first)
		next.RealRack = &RealRack{VersionID: RackID}
		saved := make(chan error)
		go func() { saved <- move(t, second, RackID, 30) }()
		if _, _, err := first.Replace(next, revision); err != nil {
			t.Fatal(err)
		}
		var refused *project.InvalidProjectError
		if err := <-saved; err != nil && !errors.As(err, &refused) {
			t.Fatal(err)
		}
		if workspace, _ := list(t, f.start(t)); workspace.RealRack.ChangedOutside {
			t.Fatal("the rack was locked and changed at once")
		}
	}
}

func TestTheRackKnowsWhatAnotherProgramSaved(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	other, _ := filestore.OpenProject(filepath.Join(f.dir, "project.json"), "", nil)
	p, _, _, _ := other.Snapshot()
	p.Name = "By another program"
	if err := save(other, p); err != nil {
		t.Fatal(err)
	}
	if known, _, _, err := s.Rack().Snapshot(); err != nil || known.Name != p.Name {
		t.Fatalf("outdated: %q, %v", known.Name, err)
	}
}

func TestARefusedChangeLeavesNoFolder(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	next, revision := list(t, s)
	_, _, conflict := s.Replace(next, `"old"`)
	next.Versions = []RackVersion{}
	_, _, invalid := s.Replace(next, revision)
	if _, err := os.Stat(filepath.Join(f.dir, "planning")); conflict == nil || invalid == nil || err == nil {
		t.Fatalf("conflict %v, invalid %v, folder %v", conflict, invalid, err)
	}
}

func TestALostOrDamagedListCanBeRestored(t *testing.T) {
	for name, spoil := range map[string]func(path string) error{
		"lost":    os.Remove,
		"damaged": func(path string) error { return os.WriteFile(path, []byte("{"), 0600) },
	} {
		t.Run(name, func(t *testing.T) {
			f := newFolder(t)
			s := f.start(t)
			next, revision := list(t, s)
			next.Patches = []SavedPatch{{ID: "patch-1", Name: "Only here", Patch: rackProject().Patch, Modules: []PatchedModule{}}}
			if _, _, err := s.Replace(next, revision); err != nil {
				t.Fatal(err)
			}
			listPath := filepath.Join(f.dir, "planning", "workspace.json")
			if err := spoil(listPath); err != nil {
				t.Fatal(err)
			}
			s = f.start(t)
			if _, _, err := s.Snapshot(); err == nil {
				t.Fatal("the loss of a patch went unnoticed")
			}
			if restored, _, err := s.Restore(); err != nil || len(restored.Patches) != 1 {
				t.Fatalf("patch not restored: %v", err)
			}
			// The list before the last save does not know the newest version, but its file is still there.
			id := copyRack(t, s, "Newest")
			if err := spoil(listPath); err != nil {
				t.Fatal(err)
			}
			if _, _, err := f.start(t).Restore(); err != nil {
				t.Fatal(err)
			}
			restored, _ := list(t, f.start(t))
			if _, ok := restored.Version(id); !ok || len(restored.Patches) != 1 {
				t.Fatalf("got %+v", restored)
			}
			if _, _, err := f.start(t).Restore(); err == nil {
				t.Fatal("restoring replaced a list that is fine")
			}
			if aside, _ := filepath.Glob(filepath.Join(f.dir, "planning", "workspace.damaged-*")); name == "damaged" && len(aside) != 2 {
				t.Fatalf("damaged lists were not kept: %v", aside)
			}
		})
	}
}

func TestRestoringNeverReplacesSomethingGood(t *testing.T) {
	f := newFolder(t)
	copyRack(t, f.start(t), "Idea")
	listPath, previousPath := filepath.Join(f.dir, "planning", "workspace.json"), filepath.Join(f.dir, "planning", "workspace.previous.json")
	good := f.read(t, "planning/workspace.json")
	damage := func(path, text string) {
		if err := os.WriteFile(path, []byte(text), 0600); err != nil {
			t.Fatal(err)
		}
	}
	damage(listPath, "{")
	s := f.start(t)
	damage(listPath, good)
	var invalid *InvalidError
	if _, _, err := s.Restore(); !errors.As(err, &invalid) || f.read(t, "planning/workspace.json") != good {
		t.Fatalf("a list repaired meanwhile was replaced: %v", err)
	}

	damage(listPath, "{")
	damage(previousPath, "{previous")
	if restored, _, err := f.start(t).Restore(); err != nil || len(restored.Versions) != 2 {
		t.Fatalf("%v, %v", restored, err)
	}
	kept, _ := filepath.Glob(filepath.Join(f.dir, "planning", "workspace.damaged-previous-*"))
	if len(kept) != 1 {
		t.Fatalf("the damaged previous list was not kept: %v", kept)
	}
}

func TestALinkDoesNotLeadOutOfTheDataFolder(t *testing.T) {
	f, outside := newFolder(t), t.TempDir()
	if err := os.Symlink(outside, filepath.Join(f.dir, "planning")); err != nil {
		t.Fatal(err)
	}
	s := f.start(t)
	_, _, err := s.Snapshot()
	_, _, restoring := s.Restore()
	if files, _ := os.ReadDir(outside); err == nil || restoring == nil || len(files) > 0 {
		t.Fatalf("%v, %v, %v", err, restoring, files)
	}
}

func TestInterruptedCopyLeavesTheListIntact(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	copyRack(t, s, "Idea")
	want, _ := list(t, s)
	// What a crash between the two writes of a copy, and one in the middle of a file, leave behind.
	for name, content := range map[string]string{"planning/versions/0123456789abcdef.json": f.read(t, "project.json"), "planning/.project-1.tmp": `{"format":`} {
		if err := os.WriteFile(filepath.Join(f.dir, name), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := list(t, f.start(t))
	if len(got.Versions) != len(want.Versions) || got.Versions[1].ID != want.Versions[1].ID {
		t.Fatalf("got %+v", got.Versions)
	}
}

func TestFailedWriteKeepsTheOldState(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	copyRack(t, s, "Idea")
	before := f.read(t, "planning/workspace.json")
	planning := filepath.Join(f.dir, "planning")
	if err := os.Chmod(planning, 0500); err != nil {
		t.Fatal(err)
	}
	defer os.Chmod(planning, 0700)
	next, revision := list(t, s)
	next.Versions = append([]RackVersion{}, next.Versions...)
	next.Versions[1].Name = "Renamed"
	if _, _, err := s.Replace(next, revision); err == nil {
		t.Fatal("no error")
	}
	if _, now := list(t, s); now != revision || f.read(t, "planning/workspace.json") != before {
		t.Fatal("the failed write left traces")
	}
}

func TestDamagedFilesAreReportedAndLeftAlone(t *testing.T) {
	for name, content := range map[string]string{"empty": "", "cut off": `{"format":1,"versions":[`, "from the future": `{"format":2,"versions":[],"patches":[]}`, "unknown field": `{"format":1,"versions":[{"id":"rack","name":"R","createdAt":"","mood":1}],"patches":[]}`} {
		t.Run(name, func(t *testing.T) {
			f := newFolder(t)
			copyRack(t, f.start(t), "Idea")
			path := filepath.Join(f.dir, "planning", "workspace.json")
			if err := os.WriteFile(path, []byte(content), 0600); err != nil {
				t.Fatal(err)
			}
			s := f.start(t)
			_, revision, err := s.Snapshot()
			var damaged *DamagedError
			if !errors.As(err, &damaged) {
				t.Fatalf("not reported: %v", err)
			}
			if _, _, err := s.Copy(RackID, "New", revision); !errors.As(err, &damaged) {
				t.Fatalf("written to: %v", err)
			}
			if _, _, _, err := s.Rack().Snapshot(); err != nil || f.read(t, "planning/workspace.json") != content {
				t.Fatal("the rack is not usable or the file was touched")
			}
		})
	}
	t.Run("lost list", func(t *testing.T) {
		f := newFolder(t)
		f.dir = filepath.Join(f.dir, "data [old]")
		if err := os.Mkdir(f.dir, 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(filepath.Join(filepath.Dir(f.dir), "project.json"), filepath.Join(f.dir, "project.json")); err != nil {
			t.Fatal(err)
		}
		copyRack(t, f.start(t), "Idea")
		_ = os.Remove(filepath.Join(f.dir, "planning", "workspace.json"))
		if _, _, err := f.start(t).Snapshot(); err == nil {
			t.Fatal("not reported")
		}
		versions := filepath.Join(f.dir, "planning", "versions")
		if err := os.Chmod(versions, 0); err != nil {
			t.Fatal(err)
		}
		defer os.Chmod(versions, 0700)
		if _, _, err := f.start(t).Snapshot(); err == nil {
			t.Fatal("a folder that cannot be read passes as empty")
		}
	})
	t.Run("lost version", func(t *testing.T) {
		f := newFolder(t)
		id := copyRack(t, f.start(t), "Idea")
		path := filepath.Join(f.dir, "planning", "versions", id+".json")
		_ = os.Remove(path)
		if _, err := f.start(t).Document(id); err == nil {
			t.Fatal("not reported")
		}
		if _, err := os.Stat(path); err == nil {
			t.Fatal("started from scratch")
		}
	})
}

func TestAnEditOnlyReachesTheVersionItWasMadeIn(t *testing.T) {
	s := newFolder(t).start(t)
	id := copyRack(t, s, "Idea")
	api := served(s)
	p, _, _, _ := s.Rack().Snapshot()
	p.Case.Placements = append([]project.Placement{}, p.Case.Placements...)
	p.Case.Placements[0].XHP = 40
	body, _ := json.Marshal(p)
	revisionOf := func(path string) string {
		w := httptest.NewRecorder()
		api.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		return w.Header().Get("ETag")
	}
	for _, try := range []struct {
		madeIn, path string
		status       int
	}{
		{id, "/api/project", http.StatusConflict},
		{RackID, "/api/planning/versions/" + id + "/project", http.StatusConflict},
		{id, "/api/planning/versions/" + id + "/project", http.StatusOK},
		{RackID, "/api/project", http.StatusOK},
	} {
		r := httptest.NewRequest(http.MethodPut, try.path, bytes.NewReader(body))
		r.Header.Set("If-Match", revisionOf(try.path))
		r.Header.Set(httpapi.MadeInHeader, try.madeIn)
		w := httptest.NewRecorder()
		api.ServeHTTP(w, r)
		if w.Code != try.status {
			t.Fatalf("made in %s, sent to %s: %d %s", try.madeIn, try.path, w.Code, w.Body)
		}
	}
}

func TestAPIServesVersionsLikeTheRack(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	h := served(s)
	call := func(method, path, etag string, body []byte) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, bytes.NewReader(body))
		if etag != "" {
			r.Header.Set("If-Match", etag)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	first := call("GET", "/api/planning", "", nil)
	if _, err := os.Stat(filepath.Join(f.dir, "planning")); err == nil {
		t.Fatal("reading created files")
	}
	if w := call("POST", "/api/planning/versions", "", []byte(`{"name":"Idea","fromId":"rack"}`)); w.Code != http.StatusPreconditionRequired {
		t.Fatalf("without If-Match: %d", w.Code)
	}
	created := call("POST", "/api/planning/versions", first.Header().Get("ETag"), []byte(`{"name":"Idea","fromId":"rack"}`))
	if created.Code != http.StatusCreated {
		t.Fatalf("%d %s", created.Code, created.Body)
	}
	if w := call("PUT", "/api/planning", first.Header().Get("ETag"), first.Body.Bytes()); w.Code != http.StatusPreconditionFailed {
		t.Fatalf("outdated: %d", w.Code)
	}
	var workspace PlanningWorkspace
	_ = json.Unmarshal(created.Body.Bytes(), &workspace)
	path := "/api/planning/versions/" + workspace.Versions[1].ID + "/project"
	loaded := call("GET", path, "", nil)
	var response project.ProjectResponse
	if err := json.Unmarshal(loaded.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	response.Project.Name = "Changed"
	body, _ := json.Marshal(response.Project)
	if w := call("PUT", path, loaded.Header().Get("ETag"), body); w.Code != http.StatusOK {
		t.Fatalf("save: %d %s", w.Code, w.Body)
	}
	if w := call("PUT", path, loaded.Header().Get("ETag"), body); w.Code != http.StatusPreconditionFailed {
		t.Fatalf("second save with the old revision: %d", w.Code)
	}
	if strings.Contains(f.read(t, "project.json"), "Changed") {
		t.Fatal("the save landed in the rack")
	}
}

func TestNewRackIsEmptyWithTheSameLibraryAndCase(t *testing.T) {
	s := newFolder(t).start(t)
	source, _, saved, _ := s.Rack().Snapshot()
	source.Case.SourceNotes = []string{"Bought second hand"}
	if _, _, err := s.Rack().SaveIfMatch(source, saved); err != nil {
		t.Fatal(err)
	}
	_, revision, err := s.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	workspace, _, err := s.Empty(RackID, "New", revision, nil)
	if err != nil {
		t.Fatal(err)
	}
	added := workspace.Versions[len(workspace.Versions)-1]
	document, err := s.Document(added.ID)
	if err != nil {
		t.Fatal(err)
	}
	got, _, _, err := document.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Instances) != 0 || len(got.Case.Placements) != 0 || len(got.Patch.Connections) != 0 || added.FromID != "" {
		t.Fatalf("not empty: %+v", got)
	}
	if got.Name != "New" || len(got.Case.SourceNotes) != 0 {
		t.Errorf("something of the other rack came along: %q, %q", got.Name, got.Case.SourceNotes)
	}
	if !reflect.DeepEqual(got.Definitions, source.Definitions) || !reflect.DeepEqual(got.Case.Rows, source.Case.Rows) {
		t.Fatal("library or case differ")
	}
	if after, _, _, _ := s.Rack().Snapshot(); !reflect.DeepEqual(after, source) {
		t.Fatal("the rack was touched")
	}
}

// served is the API of the server over these files.
func served(s *Store) http.Handler {
	return httpapi.New(app.New(app.Ports{Versions: s, Rack: func(id string) (app.Rack, error) {
		if id == "" {
			return s.Rack(), nil
		}
		return s.Document(id)
	}}))
}

// save writes on top of what is stored now.
func save(s *project.Service, p project.Project) error {
	_, _, revision, err := s.Snapshot()
	if err != nil {
		return err
	}
	_, _, err = s.SaveIfMatch(p, revision)
	return err
}

func TestTheFirstRackCanBeDeletedAndAVariationMadeItsOwn(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	variation := copyRack(t, s, "Test 2")
	workspace, revision := list(t, s)
	next := workspace
	next.Versions = append([]RackVersion{}, workspace.Versions...)
	next.Versions[0].DeletedAt = "2026-01-01T00:00:00Z"
	next.Versions[1].FromID = ""
	if _, _, err := s.Replace(next, revision); err != nil {
		t.Fatal(err)
	}
	kept, _ := list(t, f.start(t))
	if version, _ := kept.Version(variation); version.FromID != "" || kept.Versions[0].DeletedAt == "" {
		t.Fatalf("not kept: %+v", kept.Versions)
	}
	// What is deleted is not changed, also the rack in the project file.
	if err := move(t, s, RackID, 16); err == nil {
		t.Fatal("a deleted rack was changed")
	}
}

func TestANewRackTakesTheCaseItIsGiven(t *testing.T) {
	s := newFolder(t).start(t)
	source, _, _, _ := s.Rack().Snapshot()
	wider := source.Case
	wider.Rows = []project.Row{source.Case.Rows[0]}
	wider.Rows[0].CapacityHP = 168
	_, revision := list(t, s)
	workspace, _, err := s.Empty(RackID, "Wide", revision, &wider)
	if err != nil {
		t.Fatal(err)
	}
	document, _ := s.Document(workspace.Versions[1].ID)
	got, _, _, _ := document.Snapshot()
	if got.Case.Rows[0].CapacityHP != 168 || len(got.Case.Placements) != 0 {
		t.Fatalf("case: %+v", got.Case)
	}
	broken := project.Case{}
	_, revision = list(t, s)
	if _, _, err := s.Empty(RackID, "Broken", revision, &broken); err == nil {
		t.Fatal("a case that is none was taken")
	}
}

func TestAProjectFileIsAddedAsARackNamedLikeIt(t *testing.T) {
	s := newFolder(t).start(t)
	api := served(s)
	yaml, err := project.EncodeYAML(rackProject())
	if err != nil {
		t.Fatal(err)
	}
	add := func(text string) *httptest.ResponseRecorder {
		_, revision := list(t, s)
		body, _ := json.Marshal(map[string]any{"fromId": "", "name": "", "yaml": text})
		request := httptest.NewRequest(http.MethodPost, "/api/planning/versions", bytes.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("If-Match", revision)
		request.Header.Set("X-Stellwerk-Intent", "write")
		response := httptest.NewRecorder()
		api.ServeHTTP(response, request)
		return response
	}
	for range 2 {
		if response := add(string(yaml)); response.Code != http.StatusCreated {
			t.Fatalf("add: %d %s", response.Code, response.Body)
		}
	}
	workspace, _ := list(t, s)
	if len(workspace.Versions) != 3 || workspace.Versions[1].Name != "Test 2" || workspace.Versions[2].Name != "Test 3" || workspace.Versions[1].FromID != "" {
		t.Fatalf("added: %+v", workspace.Versions)
	}
	if response := add("nothing of a rack"); response.Code < 400 {
		t.Fatalf("not a rack: %d", response.Code)
	}
}

func TestHandingOverMakesNoListAndLeavesTheRackAsItIs(t *testing.T) {
	f := newFolder(t)
	s := f.start(t)
	_, _, passport, err := s.HandOver(RackID, func(p project.Project) (project.Project, string, error) {
		return p, Fingerprint(p, nil), nil
	})
	if err != nil || !passport.Valid() {
		t.Fatal(err, passport)
	}
	all, err := f.start(t).Everything()
	if err != nil || all.Passports[RackID].ID != passport.ID {
		t.Fatal(err, all.Passports)
	}
	if _, err := os.Stat(filepath.Join(f.dir, "planning", "workspace.json")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("a list was written", err)
	}
}

// Racks of the first version hold the stereo monitor as "external" gear beside the case, in variations and patches too.
func TestARackAndAVariationWithAnExternalMonitorOpenWithItOnTheDesk(t *testing.T) {
	old := rackProject()
	jack := func(id string) project.Port { return project.Port{ID: id, Label: id, Direction: "in"} }
	old.Definitions = append(old.Definitions, project.Definition{ID: "monitor", Manufacturer: "Generic", Model: "External stereo monitor", HP: 8, PanelHeightMM: 80,
		Ports: []project.Port{jack("inputL"), jack("inputR")}, Controls: []project.Control{}, Sources: []project.Source{}})
	old.Instances = append(old.Instances, project.Instance{ID: "m", DefinitionID: "monitor", Status: "external", Values: map[string]any{}})
	old.Patch.Connections = []project.Connection{{ID: "c1", From: project.Endpoint{InstanceID: "a", PortID: "out"}, To: project.Endpoint{InstanceID: "m", PortID: "inputL"}, Color: "#fff", Annotation: "note"}}
	old.Patch.Paths = []project.Path{{ID: "left", Label: "Left", Color: "#fff", ConnectionIDs: []string{"c1"}}}

	f := newFolder(t)
	saved := NewWorkspace()
	saved.Versions = append(saved.Versions, RackVersion{ID: "variation", Name: "Variation"})
	saved.Patches = []SavedPatch{{ID: "patch", Name: "Mix", Patch: old.Patch, Modules: []PatchedModule{{InstanceID: "m", Name: "External stereo monitor", Jacks: map[string]string{"inputL": "Monitor input L"}, Values: map[string]any{}}}}}
	if err := os.MkdirAll(filepath.Join(f.dir, "planning", "versions"), 0700); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]any{"project.json": old, "planning/versions/variation.json": old, "planning/workspace.json": saved} {
		data, err := json.Marshal(content)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(f.dir, name), data, 0600); err != nil {
			t.Fatal(err)
		}
	}

	s := f.start(t)
	workspace, _ := list(t, s)
	if got := workspace.Patches[0].Patch; len(got.Connections) != 1 || len(got.Paths) != 1 {
		t.Fatalf("saved patch: %+v", got)
	}
	for _, id := range []string{RackID, "variation"} {
		document, err := s.Document(id)
		if err != nil {
			t.Fatal(err)
		}
		p, _, revision, _ := document.Snapshot()
		if p.Instances[2].Status != project.StatusOffRack || len(p.Patch.Connections) != 1 || p.Patch.Connections[0].Annotation != "note" || len(p.Patch.Paths) != 1 {
			t.Fatalf("%s: %+v %+v", id, p.Instances[2], p.Patch)
		}
		// It goes like any module on the desk.
		p.Instances, p.Patch = p.Instances[:2], project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}
		if _, _, err := document.SaveIfMatch(p, revision); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
}
