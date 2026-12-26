package filestore_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/filestore"
)

func TestDesksLieInFilesOfTheirOwnAndTheListDoesNotMissThem(t *testing.T) {
	dir := t.TempDir()
	planned := filepath.Join(dir, "planning")
	anything := func(desk.Desk, desk.Desk) error { return nil }
	change := desk.DeskChange{ID: "one", Desk: "d", Ops: []desk.DeskOp{{Put: &desk.PutThing{Thing: desk.Thing{ID: "ot", Gear: "maker/box"}}}}}
	made, _, err := filestore.OpenDesks(filepath.Join(planned, "desks")).Change(change, anything)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(planned, "desks", "half.json"), []byte(`{"desk":`), 0o600); err != nil {
		t.Fatal(err)
	}
	// As after a start.
	desks, damaged, err := filestore.OpenDesks(filepath.Join(planned, "desks")).All()
	if err != nil || len(desks) != 1 || desks[0].Revision() != made.Revision() || len(damaged) != 1 || damaged[0] != "half" {
		t.Errorf("%v, %v, %v", desks, damaged, err)
	}
	// A list was never written, and a folder with desks in it alone must not look like one that was lost.
	rack, err := filestore.OpenProject(filepath.Join(dir, "project.json"), "", nil)
	if err != nil {
		t.Fatal(err)
	}
	list, _, err := filestore.OpenPlanning(planned, rack, nil, filestore.OpenDesks(filepath.Join(planned, "desks"))).Snapshot()
	if err != nil || len(list.Versions) != 1 {
		t.Errorf("the list with a desk beside it: %+v, %v", list, err)
	}
}

func TestOtherDesksTakeThePlaceOfAllThereAre(t *testing.T) {
	store := filestore.OpenDesks(filepath.Join(t.TempDir(), "desks"))
	anything := func(desk.Desk, desk.Desk) error { return nil }
	for _, id := range []string{"goes", "stays"} {
		put := desk.PutThing{Thing: desk.Thing{ID: "ot", Gear: "maker/box"}}
		if _, _, err := store.Change(desk.DeskChange{ID: "one", Desk: id, Ops: []desk.DeskOp{{Put: &put}}}, anything); err != nil {
			t.Fatal(err)
		}
	}
	next := desk.Empty("stays")
	next.Things = []desk.Thing{{ID: "other", Gear: "maker/other"}}
	if err := store.ReplaceAll([]desk.Desk{next, next}); err == nil {
		t.Error("one desk twice was taken")
	}
	if err := store.ReplaceAll([]desk.Desk{next}); err != nil {
		t.Fatal(err)
	}
	if all, _, err := store.All(); err != nil || len(all) != 1 {
		t.Errorf("%+v is still here, %v", all, err)
	}
	// One that is gone can be made anew.
	again := desk.DeskChange{ID: "two", Desk: "goes", Ops: []desk.DeskOp{{Put: &desk.PutThing{Thing: desk.Thing{ID: "ot", Gear: "maker/box"}}}}}
	if _, _, err := store.Change(again, anything); err != nil {
		t.Error(err)
	}
	if err := store.ReplaceAll([]desk.Desk{next}); err != nil {
		t.Fatal(err)
	}
	kept, err := store.Kept()
	if err != nil || len(kept) != 1 || kept[0].Revision() != next.Revision() {
		t.Errorf("%+v, %v", kept, err)
	}
}
