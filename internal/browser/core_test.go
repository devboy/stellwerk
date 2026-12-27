package browser_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"io/fs"
	"maps"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// kept is a browser that keeps its records in memory and takes over what an operation wrote, as the real one does.
type kept struct {
	records  map[string][]byte
	pictures map[string][]byte
}

func newKept() *kept {
	return &kept{records: map[string][]byte{}, pictures: map[string][]byte{}}
}

func (k *kept) Record(name string) ([]byte, error) { return k.records[name], nil }
func (k *kept) Names() ([]string, error)           { return slices.Collect(maps.Keys(k.records)), nil }
func (k *kept) Picture(path string) ([]byte, error) {
	if data, ok := k.pictures[path]; ok {
		return data, nil
	}
	return nil, fs.ErrNotExist
}

func shipped() browser.Core {
	p := project.Blank()
	p.Definitions = []project.Definition{{ID: "maker/module", Manufacturer: "Maker", Model: "Module", HP: 8, PanelHeightMM: 128.5,
		Ports:    []project.Port{{ID: "out", Label: "Out", XMM: 5, YMM: 100, Direction: "out"}, {ID: "in", Label: "In", XMM: 15, YMM: 100, Direction: "in"}},
		Controls: []project.Control{}, Sources: []project.Source{}}}
	p.Instances = []project.Instance{{ID: "one", DefinitionID: "maker/module", Status: "owned", Values: map[string]any{}}}
	p.Case.Banks = []project.Bank{{ID: "bank", Label: "Bank"}}
	p.Case.Rows = []project.Row{{ID: "row", BankID: "bank", Label: "Row", CapacityHP: 84, PitchMM: 133.35}}
	p.Case.Placements = []project.Placement{{InstanceID: "one", RowID: "row"}}
	rack, _ := library.Split(p, nil)
	one := example.Example{Name: "one", Racks: map[string]library.Rack{planning.RackID: rack}}
	return browser.Core{Library: library.Library(p.Definitions), Begin: example.Beginning{New: one, Earlier: one}}
}

func do[Answer any](t *testing.T, core browser.Core, k *kept, operation string, request any, blobs map[string][]byte) (Answer, error) {
	t.Helper()
	var none Answer
	params, err := json.Marshal(request)
	if err != nil {
		t.Fatal(err)
	}
	response, changed, err := core.Call(context.Background(), operation, params, blobs, k)
	if err != nil {
		return none, err
	}
	for name, record := range changed.Records {
		if record == nil {
			delete(k.records, name)
		} else {
			k.records[name] = record
		}
	}
	maps.Copy(k.pictures, changed.Pictures)
	answer, _ := response.(Answer)
	return answer, nil
}

func must[Answer any](t *testing.T, core browser.Core, k *kept, operation string, request any, blobs map[string][]byte) Answer {
	t.Helper()
	answer, err := do[Answer](t, core, k, operation, request, blobs)
	if err != nil {
		t.Fatalf("%s: %v", operation, err)
	}
	return answer
}

func kindOf(err error) contract.Kind {
	var known *contract.Error
	if errors.As(err, &known) {
		return known.Kind
	}
	return ""
}

func load(t *testing.T, core browser.Core, k *kept, rack string) contract.RackState {
	return must[contract.RackState](t, core, k, "loadRack", contract.RackQuery{Rack: rack}, nil)
}

func list(t *testing.T, core browser.Core, k *kept) contract.PlanningState {
	return must[contract.PlanningState](t, core, k, "loadPlanning", contract.None{}, nil)
}

func moved(state contract.RackState, xHP float64) contract.RackSave {
	p := state.Project
	p.Case.Placements = []project.Placement{{InstanceID: "one", RowID: "row", XHP: xHP}}
	return contract.RackSave{Revision: state.Revision, Project: p}
}

func at(t *testing.T, state contract.RackState) float64 {
	t.Helper()
	if len(state.Project.Case.Placements) != 1 {
		t.Fatal(state.Project.Case.Placements)
	}
	return state.Project.Case.Placements[0].XHP
}

func TestASaveIsKeptAndASecondWindowsFromTheSameStateRefused(t *testing.T) {
	core, k := shipped(), newKept()
	loaded := load(t, core, k, "")
	answer := must[contract.RackState](t, core, k, "saveRack", moved(loaded, 12), nil)
	if again := load(t, core, k, ""); again.Revision != answer.Revision || at(t, again) != 12 {
		t.Fatalf("after a reload: %+v", again.Project.Case.Placements)
	}
	if _, err := do[contract.RackState](t, core, k, "saveRack", moved(loaded, 20), nil); kindOf(err) != contract.Conflict {
		t.Fatalf("an outdated window saved: %v", err)
	}
	if at(t, load(t, core, k, "")) != 12 {
		t.Fatal("the refused save changed something")
	}
}

func TestASavedRackFollowsABetterLibraryAndKeepsItsCable(t *testing.T) {
	core, k := shipped(), newKept()
	save := moved(load(t, core, k, ""), 0)
	save.Project.Patch.Connections = []project.Connection{{ID: "c", From: project.Endpoint{InstanceID: "one", PortID: "out"}, To: project.Endpoint{InstanceID: "one", PortID: "in"}}}
	must[contract.RackState](t, core, k, "saveRack", save, nil)

	core = updated(core, func(d *project.Definition) { d.HP, d.Ports = 10, d.Ports[:1] })
	followed := load(t, core, k, "")
	d := followed.Project.Definitions[0]
	if d.HP != 10 || len(d.Ports) != 2 || len(followed.Project.Patch.Connections) != 1 {
		t.Fatalf("not followed with the cable: %+v", d)
	}
	must[contract.RackState](t, core, k, "saveRack", moved(followed, 2), nil)
	var state browser.State
	if err := json.Unmarshal(k.records["rack"], &state); err != nil || len(state.Own) != 0 {
		t.Fatalf("a followed module became the rack's own: %v %+v", err, state.Own)
	}
	followed = load(t, core, k, "")
	followed.Project.Patch.Connections = []project.Connection{}
	must[contract.RackState](t, core, k, "saveRack", moved(followed, 4), nil)
	if ports := load(t, core, k, "").Project.Definitions[0].Ports; len(ports) != 1 {
		t.Fatalf("the jack stayed without a cable: %+v", ports)
	}
}

// updated is the core of a later release, whose module is changed.
func updated(core browser.Core, change func(*project.Definition)) browser.Core {
	later := slices.Clone(core.Library.(library.Library))
	change(&later[0])
	core.Library = later
	return core
}

func own(t *testing.T, k *kept) library.Library {
	t.Helper()
	var state browser.State
	if k.records["rack"] == nil {
		return nil
	}
	if err := json.Unmarshal(k.records["rack"], &state); err != nil {
		t.Fatal(err)
	}
	return state.Own
}

// unreachable is a library whose list is here but not one of its files.
type unreachable struct{ library.Library }

func (u unreachable) Modules(ids []string) (library.Library, error) {
	if len(ids) == 0 {
		return library.Library{}, nil
	}
	return library.Library{}, &library.Unavailable{Problem: "not now"}
}

// A step of the history from before an update holds the module as the library had it then.
func TestAStepTakenBackAfterAnUpdateDoesNotKeepTheOldModuleAsOwn(t *testing.T) {
	modules, err := data.Library()
	if err != nil {
		t.Fatal(err)
	}
	content, err := os.ReadFile("../library/testdata/rene-earlier.json")
	if err != nil {
		t.Fatal(err)
	}
	var earlier project.Definition
	if err := json.Unmarshal(content, &earlier); err != nil {
		t.Fatal(err)
	}
	core, k := shipped(), newKept()
	first := core.Begin.New.Racks[planning.RackID]
	first.Modules, first.Instances, first.Case.Placements = []library.ModuleRef{}, []project.Instance{}, []project.Placement{}
	core.Library, core.Begin.New.Racks[planning.RackID] = modules, first

	before := load(t, core, k, "")
	step := before.Project
	step.Definitions = []project.Definition{earlier}
	step.Instances = []project.Instance{{ID: "one", DefinitionID: earlier.ID, Status: "owned", Values: map[string]any{}}}
	step.Case.Placements = []project.Placement{{InstanceID: "one", RowID: "row"}}

	// While the module's file can't be had the step is refused, and nothing is taken for the user's own.
	blocked := core
	blocked.Library = unreachable{modules}
	_, err = do[contract.RackState](t, blocked, k, "saveRack", contract.RackSave{Revision: before.Revision, Project: step}, nil)
	if err == nil || !strings.Contains(err.Error(), "not now") || len(own(t, k)) != 0 {
		t.Fatalf("%v, own %d", err, len(own(t, k)))
	}
	// Modules that the step holds without using them are known without their files.
	unused := before.Project
	unused.Definitions, unused.Name = []project.Definition{earlier}, "renamed"
	must[contract.RackState](t, blocked, k, "saveRack", contract.RackSave{Revision: before.Revision, Project: unused}, nil)
	if len(own(t, k)) != 0 {
		t.Fatalf("an unused copy was kept as own: %d", len(own(t, k)))
	}

	// The next try works.
	undone := must[contract.RackState](t, core, k, "saveRack", contract.RackSave{Revision: load(t, core, k, "").Revision, Project: step}, nil)
	if d := undone.Project.Definitions; len(d) != 1 || len(d[0].Controls) <= len(earlier.Controls) || len(own(t, k)) != 0 {
		t.Fatalf("the module of back then stayed: %d controls, own %d", len(d[0].Controls), len(own(t, k)))
	}
}

func TestTheRevisionOfASaveWithModulesInAnotherOrderFitsTheNextOne(t *testing.T) {
	core, k := shipped(), newKept()
	state := load(t, core, k, "")
	own := state.Project.Definitions[0]
	own.ID, own.Model = "maker/own", "Own"
	// A module of one's own before the shipped one, as an imported project may have it.
	state.Project.Definitions = []project.Definition{own, state.Project.Definitions[0]}
	saved := must[contract.RackState](t, core, k, "saveRack", contract.RackSave{Revision: state.Revision, Project: state.Project}, nil)
	must[contract.RackState](t, core, k, "saveRack", moved(saved, 4), nil)
}

func TestVersionsAreRacksOfTheirOwn(t *testing.T) {
	core, k := shipped(), newKept()
	added := must[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{FromID: "rack", Name: "Idea", Revision: list(t, core, k).Revision}, nil)
	idea := added.Workspace.Versions[1].ID
	must[contract.RackState](t, core, k, "saveRack", contract.RackSave{Rack: idea, Revision: load(t, core, k, idea).Revision, Project: moved(load(t, core, k, idea), 30).Project}, nil)
	if at(t, load(t, core, k, idea)) != 30 || at(t, load(t, core, k, "")) != 0 {
		t.Fatal("a version and the rack are not apart")
	}
	if _, err := do[contract.RackState](t, core, k, "saveRack", contract.RackSave{Rack: idea, Revision: load(t, core, k, "").Revision, Project: load(t, core, k, "").Project}, nil); kindOf(err) != contract.Conflict {
		t.Fatalf("the revision of another rack was accepted: %v", err)
	}
	if _, err := do[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{FromID: "rack", Name: "Late", Revision: list(t, core, newKept()).Revision}, nil); kindOf(err) != contract.Conflict {
		t.Fatalf("an outdated list was written: %v", err)
	}
}

func TestALockedRackRefusesToBeRebuilt(t *testing.T) {
	core, k := shipped(), newKept()
	current := list(t, core, k)
	current.Workspace.RealRack = &planning.RealRack{VersionID: "rack"}
	must[contract.PlanningState](t, core, k, "savePlanning", contract.PlanningSave{Revision: current.Revision, Workspace: current.Workspace}, nil)
	if _, err := do[contract.RackState](t, core, k, "saveRack", moved(load(t, core, k, ""), 8), nil); kindOf(err) != contract.Locked {
		t.Fatalf("moved a locked module: %v", err)
	}
	if at(t, must[contract.RackState](t, core, k, "loadLockedRack", contract.None{}, nil)) != 0 {
		t.Fatal("the rack as locked is not there")
	}
}

func TestADamagedListIsLeftAloneAndCanBeBroughtBack(t *testing.T) {
	core, k := shipped(), newKept()
	must[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{FromID: "rack", Name: "Idea", Revision: list(t, core, k).Revision}, nil)
	k.records["list"] = []byte("{")
	if _, err := do[contract.PlanningState](t, core, k, "loadPlanning", contract.None{}, nil); kindOf(err) != contract.Damaged {
		t.Fatalf("%v", err)
	}
	if load(t, core, k, "").Revision == "" {
		t.Fatal("the rack is not usable beside a damaged list")
	}
	restored := must[contract.PlanningState](t, core, k, "restorePlanning", contract.None{}, nil)
	if len(restored.Workspace.Versions) != 2 || !bytes.Equal(k.records["list.damaged"], []byte("{")) {
		t.Fatalf("%+v", restored.Workspace.Versions)
	}
}

func uploaded(t *testing.T) []byte {
	t.Helper()
	var out bytes.Buffer
	if err := png.Encode(&out, image.NewNRGBA(image.Rect(0, 0, 10, 32))); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestEverythingGoesIntoOneFileAndComesBackIntoAnEmptyBrowser(t *testing.T) {
	core, k := shipped(), newKept()
	picture := must[contract.Picture](t, core, k, "addPicture", struct{}{}, map[string][]byte{"image": uploaded(t)})
	state := load(t, core, k, "")
	own := state.Project.Definitions[0]
	own.ID, own.Model = "maker/own", "Own"
	own.PanelAsset = &project.Asset{Path: picture.Path, Permission: project.PermissionOwn}
	state.Project.Definitions = append(state.Project.Definitions, own)
	must[contract.RackState](t, core, k, "saveRack", contract.RackSave{Revision: state.Revision, Project: state.Project}, nil)
	planned := list(t, core, k)
	planned.Workspace.Patches = []planning.SavedPatch{{ID: "patch-1", Name: "Kick", Patch: project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}, Modules: []planning.PatchedModule{}}}
	planned = must[contract.PlanningState](t, core, k, "savePlanning", contract.PlanningSave{Revision: planned.Revision, Workspace: planned.Workspace}, nil)
	planned = must[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{FromID: "rack", Name: "Idea", Revision: planned.Revision}, nil)
	idea := planned.Workspace.Versions[1].ID
	must[contract.RackState](t, core, k, "saveRack", contract.RackSave{Rack: idea, Revision: load(t, core, k, idea).Revision, Project: moved(load(t, core, k, idea), 30).Project}, nil)
	locked := list(t, core, k)
	locked.Workspace.RealRack = &planning.RealRack{VersionID: "rack"}
	must[contract.PlanningState](t, core, k, "savePlanning", contract.PlanningSave{Revision: locked.Revision, Workspace: locked.Workspace}, nil)

	saved := must[contract.File](t, core, k, "saveEverything", contract.None{}, nil)
	fresh := newKept()
	must[contract.None](t, core, fresh, "openEverything", struct{}{}, map[string][]byte{"archive": saved.Content})

	if !bytes.Equal(fresh.pictures[picture.Path], k.pictures[picture.Path]) {
		t.Fatal("the picture did not come back")
	}
	if !jsonEqual(t, load(t, core, fresh, "").Project, load(t, core, k, "").Project) || at(t, load(t, core, fresh, idea)) != 30 {
		t.Fatal("the racks are not as they were")
	}
	if !jsonEqual(t, list(t, core, fresh).Workspace, list(t, core, k).Workspace) {
		t.Fatalf("%+v", list(t, core, fresh).Workspace)
	}
	// What was there before can be brought back.
	must[contract.None](t, core, fresh, "undoOpening", contract.None{}, nil)
	if at(t, load(t, core, fresh, "")) != 0 || len(list(t, core, fresh).Workspace.Versions) != 1 {
		t.Fatalf("%+v", list(t, core, fresh).Workspace)
	}
}

func TestOpeningNothingBackSaysSo(t *testing.T) {
	core, k := shipped(), newKept()
	if _, err := do[contract.None](t, core, k, "undoOpening", contract.None{}, nil); kindOf(err) != contract.Invalid || len(k.records) != 0 {
		t.Fatalf("%v %v", err, k.records)
	}
}

func TestAFileWithModulesTheLibraryDoesNotKnowOpensAndAnotherFormatDoesNot(t *testing.T) {
	core, k := shipped(), newKept()
	state := load(t, core, k, "")
	unknown := state.Project
	unknown.Name = state.Name
	unknown.Definitions = append([]project.Definition(nil), unknown.Definitions...)
	unknown.Definitions[0].ID = "old-1"
	unknown.Instances = []project.Instance{{ID: "one", DefinitionID: "old-1", Status: "owned", Values: map[string]any{}}}
	unknown.Case.Placements, unknown.Patch = []project.Placement{}, project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}
	add := func(p project.Project) (contract.PlanningState, error) {
		yaml, err := project.EncodeYAML(p)
		if err != nil {
			t.Fatal(err)
		}
		revision := list(t, core, k).Revision
		return do[contract.PlanningState](t, core, k, "addVersion", contract.VersionCopy{Revision: revision, YAML: string(yaml)}, nil)
	}
	added, err := add(unknown)
	if err != nil {
		t.Fatal(err)
	}
	versions := added.Workspace.Versions
	if opened := load(t, core, k, versions[len(versions)-1].ID); opened.Project.Instances[0].DefinitionID != "old-1" {
		t.Fatalf("%+v", opened.Project.Instances)
	}
	other := unknown
	other.Version = 0
	_, err = add(other)
	if kindOf(err) != contract.Invalid || err.Error() != "this file is in a format that this version of Stellwerk cannot read" {
		t.Fatal(err)
	}
}

func TestAFileThatIsNotOursChangesNothing(t *testing.T) {
	core, k := shipped(), newKept()
	for _, file := range [][]byte{[]byte("not a zip"), {}} {
		if _, err := do[contract.None](t, core, k, "openEverything", struct{}{}, map[string][]byte{"archive": file}); kindOf(err) != contract.Invalid {
			t.Fatalf("%q: %v", file, err)
		}
	}
	if len(k.records) != 0 {
		t.Fatal(k.records)
	}
}

func TestALinkedRackBecomesAVersionOfOnesOwn(t *testing.T) {
	core, k := shipped(), newKept()
	must[contract.RackState](t, core, k, "saveRack", moved(load(t, core, k, ""), 16), nil)
	link := must[contract.Link](t, core, k, "makeLink", contract.LinkOrder{}, nil)
	if len(link.StandIns) != 0 {
		t.Fatal(link.StandIns)
	}
	visitor := newKept()
	shown := must[contract.LinkedRack](t, core, visitor, "readLink", contract.LinkCode{Code: link.Code}, nil)
	if shown.Project.Case.Placements[0].XHP != 16 || len(visitor.records) != 0 {
		t.Fatal("looking at a link stored something")
	}
	added := must[contract.PlanningState](t, core, visitor, "addVersion", contract.VersionCopy{Name: "Sent", Link: link.Code, Revision: list(t, core, visitor).Revision}, nil)
	version := added.Workspace.Versions[1]
	if version.FromID != "" || load(t, core, visitor, version.ID).Project.Case.Placements[0].XHP != 16 || at(t, load(t, core, visitor, "")) != 0 {
		t.Fatalf("%+v", version)
	}
}

func jsonEqual(t *testing.T, a, b any) bool {
	t.Helper()
	x, errX := json.Marshal(a)
	y, errY := json.Marshal(b)
	if errX != nil || errY != nil {
		t.Fatal(errX, errY)
	}
	return bytes.Equal(x, y)
}
