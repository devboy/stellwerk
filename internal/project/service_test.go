package project_test

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/devboy/stellwerk/internal/filestore"
	. "github.com/devboy/stellwerk/internal/project"
)

// save writes on top of what is stored now.
func save(s *Service, p Project) error {
	_, _, revision, err := s.Snapshot()
	if err != nil {
		return err
	}
	_, _, err = s.SaveIfMatch(p, revision)
	return err
}

func TestServiceClassifiesInvalidAndStorageErrors(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	s, err := filestore.OpenProject(path, "")
	if err != nil {
		t.Fatal(err)
	}
	if err = save(s, Project{}); err == nil {
		t.Fatal("invalid snapshot accepted")
	} else {
		var invalidErr *InvalidProjectError
		if !errors.As(err, &invalidErr) {
			t.Fatalf("validation failure lacks typed classification: %T %v", err, err)
		}
	}
	if err = os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	if err = save(s, Fixture()); err == nil {
		t.Fatal("save to a directory should fail")
	} else {
		var storageErr *StorageError
		if !errors.As(err, &storageErr) {
			t.Fatalf("persistence failure lacks typed classification: %T %v", err, err)
		}
	}
}

func TestConditionalServiceWritesRejectStaleRevision(t *testing.T) {
	s, err := filestore.OpenProject(filepath.Join(t.TempDir(), "project.json"), "")
	if err != nil {
		t.Fatal(err)
	}
	_, _, revision, err := s.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	first := Fixture()
	first.Name = "first"
	if _, _, err = s.SaveIfMatch(first, revision); err != nil {
		t.Fatalf("matching save failed: %v", err)
	}
	second := Fixture()
	second.Name = "second"
	if _, _, err = s.SaveIfMatch(second, revision); err == nil {
		t.Fatal("stale save unexpectedly succeeded")
	} else {
		var conflict *RevisionConflictError
		if !errors.As(err, &conflict) {
			t.Fatalf("stale save error = %T %v", err, err)
		}
	}
	got, _, _, err := s.Snapshot()
	if err != nil || got.Name != "first" {
		t.Fatalf("stale save changed current project: %q (%v)", got.Name, err)
	}
	encoded, err := EncodeYAML(second)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, err = s.ImportYAMLIfMatch(encoded, revision); err == nil {
		t.Fatal("stale import unexpectedly succeeded")
	}
	_, _, nextRevision, err := s.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, err = s.ImportYAMLIfMatch(encoded, nextRevision); err != nil {
		t.Fatalf("matching import failed: %v", err)
	}
}
func TestServiceFailedImportIsAtomicAndReloads(t *testing.T) {
	path := filepath.Join(t.TempDir(), "project.json")
	s, e := filestore.OpenProject(path, "")
	if e != nil {
		t.Fatal(e)
	}
	p := Fixture()
	if e = save(s, p); e != nil {
		t.Fatal(e)
	}
	if _, _, _, e = s.ImportYAMLIfMatch([]byte("version: 1\nunknown: true\n"), ""); e == nil {
		t.Fatal("invalid import accepted")
	}
	reloaded, e := filestore.OpenProject(path, "")
	if e != nil {
		t.Fatal(e)
	}
	got, _, _, e := reloaded.Snapshot()
	if e != nil {
		t.Fatal(e)
	}
	if got.Name != "test" {
		t.Fatalf("failed import changed saved state: %s", got.Name)
	}
	if _, e = os.Stat(path); e != nil {
		t.Fatal(e)
	}
}

func TestSaveMayMakeAnOverFullRowLessFull(t *testing.T) {
	p := Fixture()
	p.Case.Rows[0].CapacityHP = 3 // both 4 HP modules together are far too wide
	seed := filepath.Join(t.TempDir(), "seed.json")
	data, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(seed, data, 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := filestore.OpenProject(filepath.Join(t.TempDir(), "project.json"), seed)
	if err != nil {
		t.Fatal(err)
	}
	less := Fixture()
	less.Case.Rows[0].CapacityHP = 3
	less.Instances[1].Status = "off-rack"
	less.Case.Placements = less.Case.Placements[:1]
	if err := save(s, less); err != nil {
		t.Fatalf("taking a module out of an over-full row was refused: %v", err)
	}
	more := p
	more.Instances = append([]Instance(nil), p.Instances...)
	more.Instances = append(more.Instances, Instance{ID: "osc3", DefinitionID: "osc", Status: "owned", Values: map[string]any{}})
	more.Case.Placements = append(append([]Placement(nil), p.Case.Placements...), Placement{InstanceID: "osc3", RowID: "row", XHP: 16})
	if err := save(s, more); err == nil {
		t.Fatal("making an over-full row fuller was accepted")
	}
}
