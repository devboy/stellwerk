package data

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"testing"

	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/project"
)

func TestShippedDataIsValid(t *testing.T) {
	library, err := Library()
	if err != nil {
		t.Fatal(err)
	}
	whole := project.Blank()
	whole.Definitions = library
	if _, err := project.Validate(whole); err != nil {
		t.Fatal(err)
	}
	for _, module := range library {
		if module.PanelAsset != nil {
			t.Errorf("%s ships a photograph", module.ID)
		}
	}
	cases, err := fs.Glob(files, "library/cases/*/*/case.json")
	if err != nil || len(cases) == 0 {
		t.Fatal("no cases", err)
	}
	for _, name := range cases {
		content, err := files.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		var entry project.Case
		decoder := json.NewDecoder(bytes.NewReader(content))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&entry); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		// A case that comes in any size has none of its own.
		if entry.Rows == nil {
			continue
		}
		rack := project.Blank()
		rack.Case = entry
		if _, err := project.Validate(rack); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestEveryLibraryModuleSaysWhatItDoes(t *testing.T) {
	modules, err := Library()
	if err != nil {
		t.Fatal(err)
	}
	for _, module := range modules {
		if len(module.Does) == 0 {
			t.Errorf("%s does not say what it does", module.ID)
		}
		if err := project.ValidateDefinition(module); err != nil {
			t.Error(err)
		}
	}
}

func TestOtherNamesLeadToOneModule(t *testing.T) {
	modules, err := Library()
	if err != nil {
		t.Fatal(err)
	}
	var shared []modulargridcsv.Sharing
	if err := read("library/shared-names.json", &shared); err != nil {
		t.Fatal(err)
	}
	for _, problem := range modulargridcsv.CheckAliases(modulargridcsv.KnownModules(modules), shared) {
		t.Errorf("data/library/shared-names.json: %s", problem)
	}
}

// go:embed skips names reserved on Windows, such as con or aux, without a word.
func TestEveryLibraryFileIsEmbedded(t *testing.T) {
	err := filepath.WalkDir("library", func(name string, entry os.DirEntry, err error) error {
		if err != nil || filepath.Ext(name) != ".json" {
			return err
		}
		if _, err := fs.Stat(files, filepath.ToSlash(name)); err != nil {
			t.Errorf("data/%s is not shipped: %v", filepath.ToSlash(name), err)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
