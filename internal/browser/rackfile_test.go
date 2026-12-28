package browser_test

import (
	"archive/zip"
	"bytes"
	"io"
	"slices"
	"testing"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

func saveFile(t *testing.T, core browser.Core, k *kept, rack string) []byte {
	t.Helper()
	return must[contract.File](t, core, k, "saveRackFile", contract.RackQuery{Rack: rack}, nil).Content
}

func read(t *testing.T, core browser.Core, k *kept, file []byte) contract.FileContent {
	t.Helper()
	return must[contract.FileContent](t, core, k, "readRackFile", contract.FileLook{}, map[string][]byte{"file": file})
}

func open(t *testing.T, core browser.Core, k *kept, file []byte, as contract.FileOpen, target string) contract.PlanningState {
	t.Helper()
	return must[contract.PlanningState](t, core, k, "openRackFile",
		contract.FileOpening{Revision: list(t, core, k).Revision, As: as, Target: target}, map[string][]byte{"file": file})
}

func moveTo(t *testing.T, core browser.Core, k *kept, rack string, xHP float64) {
	t.Helper()
	save := moved(load(t, core, k, rack), xHP)
	save.Rack = rack
	must[contract.RackState](t, core, k, "saveRack", save, nil)
}

// take does what the app does: it saves the taken rack as one change and then notes the file.
func take(t *testing.T, core browser.Core, k *kept, file []byte, found contract.FileContent) {
	t.Helper()
	save := contract.RackSave{Rack: found.Target, Revision: load(t, core, k, found.Target).Revision, Project: *found.Taken}
	must[contract.RackState](t, core, k, "saveRack", save, nil)
	note(t, core, k, file, found.Target)
}

func note(t *testing.T, core browser.Core, k *kept, file []byte, target string) []string {
	t.Helper()
	return must[contract.PassportStates](t, core, k, "noteRackFile", contract.FileNote{Target: target}, map[string][]byte{"file": file}).States
}

func restate(t *testing.T, core browser.Core, k *kept, states []string, present bool) {
	t.Helper()
	must[contract.None](t, core, k, "restatePassport", contract.PassportChange{States: states, Present: present}, nil)
}

// handedOver is one person's rack in the browser of another.
func handedOver(t *testing.T, core browser.Core) (a, b *kept, theirs string) {
	t.Helper()
	a, b = newKept(), newKept()
	file := saveFile(t, core, a, "")
	if found := read(t, core, b, file); found.Relation != planning.RelationNew {
		t.Fatalf("a rack that is not here: %+v", found)
	}
	added := open(t, core, b, file, contract.OpenNew, "")
	return a, b, added.Workspace.Versions[1].ID
}

func relation(t *testing.T, core browser.Core, k *kept, file []byte, want planning.Relation, target string) contract.FileContent {
	t.Helper()
	found := read(t, core, k, file)
	if found.Relation != want || found.Target != target {
		t.Fatalf("want %s of %q, got %s of %q", want, target, found.Relation, found.Target)
	}
	return found
}

func TestARackGoesThereAndBackAndIsRecognised(t *testing.T) {
	core := shipped()
	a, b, theirs := handedOver(t, core)
	first := saveFile(t, core, a, "")
	relation(t, core, b, first, planning.RelationSame, theirs)

	moveTo(t, core, b, theirs, 12)
	back := saveFile(t, core, b, theirs)
	found := relation(t, core, a, back, planning.RelationFurther, "rack")
	if x := found.Taken.Case.Placements[0].XHP; x != 12 || at(t, load(t, core, a, "")) != 0 {
		t.Fatalf("looking changed the rack, or shows %v", x)
	}
	take(t, core, a, back, found)
	relation(t, core, a, back, planning.RelationSame, "rack")
	relation(t, core, a, first, planning.RelationOlder, "rack")

}

// What was taken and undone is not what one goes on from: the sender's change must not be lost at the next hand-over.
func TestWhatUndoTookBackNoLongerCounts(t *testing.T) {
	core := shipped()
	a, b, theirs := handedOver(t, core)
	moveTo(t, core, b, theirs, 12)
	back := saveFile(t, core, b, theirs)
	save := contract.RackSave{Revision: load(t, core, a, "").Revision, Project: *read(t, core, a, back).Taken}
	added := note(t, core, a, back, "rack")
	must[contract.RackState](t, core, a, "saveRack", save, nil)
	restate(t, core, a, added, false)
	moveTo(t, core, a, "", 0)

	relation(t, core, a, back, planning.RelationFurther, "rack")
	moveTo(t, core, a, "", 40)
	relation(t, core, b, saveFile(t, core, a, ""), planning.RelationBoth, theirs)
	// Redo brings it back as something one builds on.
	restate(t, core, a, added, true)
	relation(t, core, a, back, planning.RelationOlder, "rack")
}

func TestARackChangedByBothAndUndoneIsNotTakenForOlder(t *testing.T) {
	core := shipped()
	a, b, theirs := handedOver(t, core)
	moveTo(t, core, a, "", 30)
	moveTo(t, core, b, theirs, 12)
	back := saveFile(t, core, b, theirs)
	found := relation(t, core, a, back, planning.RelationBoth, "rack")
	added := note(t, core, a, back, "rack")
	must[contract.RackState](t, core, a, "saveRack", contract.RackSave{Revision: load(t, core, a, "").Revision, Project: *found.Taken}, nil)
	restate(t, core, a, added, false)
	moveTo(t, core, a, "", 30)
	relation(t, core, a, back, planning.RelationBoth, "rack")
}

func TestAPassportLeftOnOtherContentIsNotBelieved(t *testing.T) {
	core := shipped()
	a, b, theirs := handedOver(t, core)
	other := load(t, core, a, "")
	other.Project.Instances, other.Project.Case.Placements = slices.Clone(other.Project.Instances), slices.Clone(other.Project.Case.Placements)
	other.Project.Instances[0].ID = "another"
	other.Project.Case.Placements[0].InstanceID = "another"
	must[contract.RackState](t, core, a, "saveRack", contract.RackSave{Revision: other.Revision, Project: other.Project}, nil)
	relation(t, core, b, saveFile(t, core, a, ""), planning.RelationBoth, theirs)
}

func TestARackChangedByBothIsKeptAsAVariationBesideOnesOwn(t *testing.T) {
	core := shipped()
	a, b, theirs := handedOver(t, core)
	moveTo(t, core, a, "", 30)
	moveTo(t, core, b, theirs, 12)
	back := saveFile(t, core, b, theirs)
	relation(t, core, a, back, planning.RelationBoth, "rack")

	added := open(t, core, a, back, contract.OpenVariation, "rack")
	variation := added.Workspace.Versions[1]
	if variation.FromID != "rack" || at(t, load(t, core, a, variation.ID)) != 12 || at(t, load(t, core, a, "")) != 30 {
		t.Fatalf("%+v", variation)
	}
	relation(t, core, a, back, planning.RelationSame, variation.ID)
	// Going on from their state is taken into the variation, not over one's own.
	moveTo(t, core, b, theirs, 20)
	relation(t, core, a, saveFile(t, core, b, theirs), planning.RelationFurther, variation.ID)
}

func TestAnUpdateOfTheLibraryIsNoChange(t *testing.T) {
	core := shipped()
	a, b, theirs := handedOver(t, core)
	first := saveFile(t, core, a, "")
	later := updated(core, func(d *project.Definition) { d.Description, d.Model = "new words", "Module II" })
	relation(t, later, a, first, planning.RelationSame, "rack")
	moveTo(t, later, b, theirs, 12)
	relation(t, later, a, saveFile(t, later, b, theirs), planning.RelationFurther, "rack")
}

func TestAMissingOrDamagedPassportTakesNothingAway(t *testing.T) {
	core := shipped()
	a, b, theirs := handedOver(t, core)
	back := saveFile(t, core, b, theirs)
	a.records["passport/rack"] = []byte("{")
	relation(t, core, a, back, planning.RelationNew, "")
	if before := load(t, core, a, ""); at(t, before) != 0 {
		t.Fatal(before)
	}
	// The next hand-over gives a new passport.
	saveFile(t, core, a, "")

	yaml := must[contract.File](t, core, b, "exportRack", contract.RackQuery{Rack: theirs}, nil).Content
	relation(t, core, a, yaml, planning.RelationNew, "")
	named := must[contract.FileContent](t, core, a, "readRackFile", contract.FileLook{Target: "rack"}, map[string][]byte{"file": yaml})
	if named.Relation != planning.RelationUnlinked || named.Taken == nil {
		t.Fatalf("%+v", named)
	}

	damaged := rewritten(t, back, func(manifest []byte) []byte {
		return bytes.Replace(manifest, []byte(`"handedOver":["`), []byte(`"handedOver":["?`), 1)
	})
	relation(t, core, b, damaged, planning.RelationNew, "")
}

func manifestOf(t *testing.T, file []byte) []byte {
	t.Helper()
	zipped, err := zip.NewReader(bytes.NewReader(file), int64(len(file)))
	if err != nil {
		t.Fatal(err)
	}
	entry, err := zipped.Open("stellwerk.json")
	if err != nil {
		t.Fatal(err)
	}
	data, err := io.ReadAll(entry)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func rewritten(t *testing.T, file []byte, change func([]byte) []byte) []byte {
	t.Helper()
	var out bytes.Buffer
	zipped := zip.NewWriter(&out)
	entry, err := zipped.Create("stellwerk.json")
	if err == nil {
		_, err = entry.Write(change(manifestOf(t, file)))
	}
	if err != nil || zipped.Close() != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestEverythingKeepsTheOldFormatUntilThereIsAPassport(t *testing.T) {
	core, k := shipped(), newKept()
	moveTo(t, core, k, "", 4)
	everything := func() contract.File {
		return must[contract.File](t, core, k, "saveEverything", contract.None{}, nil)
	}
	plain := everything()
	if manifest := manifestOf(t, plain.Content); !bytes.HasPrefix(manifest, []byte(`{"format":1,"savedAt"`)) || bytes.Contains(manifest, []byte("passport")) {
		t.Fatalf("%s", manifest)
	}
	rack, listed := slices.Clone(k.records["rack"]), slices.Clone(k.records["list"])
	file := saveFile(t, core, k, "")
	if !bytes.Equal(rack, k.records["rack"]) || !bytes.Equal(listed, k.records["list"]) {
		t.Fatal("handing a rack over changed the rack or the list")
	}
	marked := everything()
	if !bytes.HasPrefix(manifestOf(t, marked.Content), []byte(`{"format":2,"kind":"everything"`)) {
		t.Fatalf("%s", manifestOf(t, marked.Content))
	}
	other := newKept()
	must[contract.None](t, core, other, "openEverything", contract.ArchiveUpload{}, map[string][]byte{"archive": marked.Content})
	relation(t, core, other, file, planning.RelationSame, "rack")
	// The old file takes the passport away with everything else, and Undo brings it back.
	must[contract.None](t, core, other, "openEverything", contract.ArchiveUpload{}, map[string][]byte{"archive": plain.Content})
	relation(t, core, other, file, planning.RelationNew, "")
	must[contract.None](t, core, other, "undoOpening", contract.None{}, nil)
	relation(t, core, other, file, planning.RelationSame, "rack")

	if found := read(t, core, k, plain.Content); found.Kind != archive.KindEverything {
		t.Fatalf("%+v", found)
	}
}

func TestTheFileOfANamedDeskGoesByItsName(t *testing.T) {
	core, k := withGear(t), newKept()
	made, _ := laidOut(t, core, k)
	must[contract.ChangedDesk](t, core, k, "changeDesk", desk.DeskChange{ID: "two", Desk: "d", Base: made.Revision, Ops: []desk.DeskOp{{Rename: &desk.RenameDesk{Name: "Live set"}}}}, nil)
	file := must[contract.File](t, core, k, "saveDeskFile", contract.DeskQuery{Desk: "d"}, nil)
	found := must[contract.FileIdentity](t, core, k, "identifyFile", contract.FileUpload{}, map[string][]byte{"file": file.Content})
	if found.Name != "Live set" || file.Name != "live-set.stellwerk" {
		t.Fatalf("%q in %q", found.Name, file.Name)
	}
}

// What a file is, is told by what is in it: nothing here goes by a name.
func TestAFileIsKnownByWhatIsInIt(t *testing.T) {
	core, k := withGear(t), newKept()
	laidOut(t, core, k)
	saved := func(operation string, request any) []byte {
		return must[contract.File](t, core, k, operation, request, nil).Content
	}
	rack := saveFile(t, core, k, "")
	said := func(file []byte) contract.FileIdentity {
		found := must[contract.FileIdentity](t, core, k, "identifyFile", contract.FileUpload{}, map[string][]byte{"file": file})
		found.SavedAt, found.Name = "", ""
		return found
	}
	for what, is := range map[string]struct {
		file []byte
		want contract.FileIdentity
	}{
		"a rack":     {rack, contract.FileIdentity{Kind: contract.FoundRack, Modules: 1}},
		"a desk":     {saved("saveDeskFile", contract.DeskQuery{Desk: "d"}), contract.FileIdentity{Kind: contract.FoundDesk, Racks: 2, Devices: 1}},
		"everything": {saved("saveEverything", contract.None{}), contract.FileIdentity{Kind: contract.FoundEverything, Racks: 2}},
		"a project":  {saved("exportRack", contract.RackQuery{}), contract.FileIdentity{Kind: contract.FoundProject, Modules: 1}},
		"modules":    {saved("exportModules", contract.ModuleExport{DefinitionIDs: []string{"maker/module"}}), contract.FileIdentity{Kind: contract.FoundModules, Modules: 1}},
		"newer": {rewritten(t, rack, func(manifest []byte) []byte {
			return bytes.Replace(manifest, []byte(`"format":2`), []byte(`"format":99`), 1)
		}), contract.FileIdentity{Kind: contract.FoundNewer}},
		"cut short":    {rack[:len(rack)/2], contract.FileIdentity{Kind: contract.FoundBroken}},
		"a data sheet": {[]byte("ModulesRack.row,ModulesRack.col,Module.name,Module.te,Module.current5v,Module.current_plus,Module.current_min,Module.depth,Module.is_passive,Module.vendor_id,Module.id,Module.Vendor.name\n1,1,Module,8,0,0,0,20,0,1,2,Maker\n"), contract.FileIdentity{Kind: contract.FoundModularGrid, Modules: 1}},
		"a picture":    {uploaded(t), contract.FileIdentity{Kind: contract.FoundPicture}},
		"a letter":     {[]byte("Dear friend, here is my rack."), contract.FileIdentity{Kind: contract.FoundUnknown}},
	} {
		if found := said(is.file); found != is.want {
			t.Errorf("%s: %+v", what, found)
		}
	}
}
