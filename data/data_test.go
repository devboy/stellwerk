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
	demo, err := Demo()
	if err != nil {
		t.Fatal(err)
	}
	modules := map[string]project.Definition{}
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
		modules[module.ID] = module
		if module.PanelAsset != nil {
			t.Errorf("%s ships a photograph", module.ID)
		}
	}
	if _, err := project.Validate(demo); err != nil {
		t.Fatal(err)
	}
	if warnings := project.PlacementIssues(demo); len(warnings) != 0 || len(demo.Patch.Connections) == 0 {
		t.Fatal("the demonstration rack needs cables and no warnings", warnings)
	}
	for _, module := range demo.Definitions {
		if module.StandIn {
			t.Errorf("the demonstration rack uses %s, which the library does not have", module.ID)
		}
	}

	limits := demo.Case.Limits
	if limits == nil || limits.SupplyMa == nil {
		t.Fatal("the case of the demonstration rack says nothing about its supplies")
	}
	placed := map[string]project.Definition{}
	var draw [3]float64
	for _, instance := range demo.Instances {
		module := modules[instance.DefinitionID]
		placed[instance.ID] = module
		if module.DepthMM > limits.ModuleDepthMM {
			t.Errorf("%s is too deep for the case", module.ID)
		}
		if module.Power == nil {
			t.Errorf("%s does not say what it draws", module.ID)
			continue
		}
		for rail, ma := range []*float64{module.Power.Plus12Ma, module.Power.Minus12Ma, module.Power.Plus5Ma} {
			if ma != nil {
				draw[rail] += *ma
			}
		}
	}
	for rail, ma := range []*float64{limits.SupplyMa.Plus12Ma, limits.SupplyMa.Minus12Ma, limits.SupplyMa.Plus5Ma} {
		if ma == nil || draw[rail] > *ma {
			t.Errorf("rail %d of the case cannot give %g mA", rail, draw[rail])
		}
	}

	tagged := map[string]bool{}
	for _, tag := range demo.Patch.Paths {
		for _, cable := range tag.ConnectionIDs {
			tagged[cable] = true
		}
	}
	direction := func(end project.Endpoint) project.PortDirection {
		for _, port := range placed[end.InstanceID].Ports {
			if port.ID == end.PortID {
				return port.Direction
			}
		}
		return ""
	}
	for _, cable := range demo.Patch.Connections {
		if direction(cable.From) != "out" || direction(cable.To) != "in" {
			t.Errorf("cable %s does not go from an output to an input", cable.ID)
		}
		if !tagged[cable.ID] {
			t.Errorf("cable %s has no tag", cable.ID)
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
