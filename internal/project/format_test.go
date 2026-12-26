package project_test

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

// sevenU is a rack with an Intellijel 1U row over a 3U row, and a module of each format on the desk.
func sevenU() project.Project {
	p := project.Blank()
	p.Name = "7U"
	for id, height := range map[string]float64{"three": 128.5, "intellijel": 39.65, "pulp": 43.18} {
		p.Definitions = append(p.Definitions, project.Definition{ID: id, Manufacturer: "Maker", Model: id, HP: 6, PanelHeightMM: height,
			Ports: []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{}})
		p.Instances = append(p.Instances, project.Instance{ID: "my-" + id, DefinitionID: id, Status: project.StatusOffRack, Values: map[string]any{}})
	}
	p.Case = project.Case{Name: "Own case", GeometryConfidence: "drawn", SourceNotes: []string{}, Placements: []project.Placement{},
		Banks: []project.Bank{{ID: "b", Label: "Upright"}},
		Rows: []project.Row{
			{ID: "shallow", BankID: "b", Label: "1U", CapacityHP: 84, PitchMM: project.ShallowPitchMM, Format: project.FormatIntellijel},
			{ID: "tall", BankID: "b", Label: "Row 1", CapacityHP: 84, PitchMM: project.PitchMM, OffsetMM: project.ShallowPitchMM},
		}}
	return p
}

func TestAModuleGoesOnlyIntoARowOfItsFormat(t *testing.T) {
	for instance, row := range map[string]string{"three": "tall", "intellijel": "shallow", "pulp": ""} {
		for _, into := range []string{"tall", "shallow"} {
			p := sevenU()
			p.Case.Placements = []project.Placement{{InstanceID: "my-" + instance, RowID: into}}
			issues := project.PlacementIssues(p)
			if wrong := into != row; wrong != (len(issues) > 0) {
				t.Errorf("%s in %s: %v", instance, into, issues)
			}
		}
	}
}

func TestAnUnknownRowFormatIsRefused(t *testing.T) {
	p := sevenU()
	if _, err := project.Validate(p); err != nil {
		t.Fatal(err)
	}
	p.Case.Rows[0].Format = "2u"
	if _, err := project.Validate(p); err == nil {
		t.Fatal("a row of no known format was taken")
	}
}

func TestOnlyA1URowSaysItsFormat(t *testing.T) {
	data, err := json.Marshal(sevenU())
	if err != nil {
		t.Fatal(err)
	}
	// Racks without 1U are written as before: the 3U row has no word about its format.
	if strings.Count(string(data), `"format"`) != 1 {
		t.Fatal(string(data))
	}
	again, err := project.DecodeJSON(data)
	if err != nil {
		t.Fatal(err)
	}
	out, err := json.Marshal(again)
	if err != nil || !bytes.Equal(data, out) {
		t.Fatalf("%v\n%s\n%s", err, data, out)
	}
}

func TestBothHalvesOfAFoldingCaseHaveThe1URow(t *testing.T) {
	p := project.Blank()
	p.Case = project.Case{Body: project.BodyFold, Name: "Folding case", GeometryConfidence: "drawn", SourceNotes: []string{}, Placements: []project.Placement{},
		Banks: []project.Bank{{ID: "bank-upper", Label: "Upper half", TiltDeg: 10}, {ID: "bank-lower", Label: "Lower half", TiltDeg: 90}}}
	p.Name = "Fold"
	for _, bank := range []string{"bank-upper", "bank-lower"} {
		p.Case.Rows = append(p.Case.Rows, project.Row{ID: bank, BankID: bank, Label: bank, CapacityHP: 84, PitchMM: project.PitchMM})
	}
	shallow := func(bank string) project.Row {
		return project.Row{ID: "1u-" + bank, BankID: bank, Label: "1U", CapacityHP: 84, PitchMM: project.ShallowPitchMM, Format: project.FormatPulpLogic}
	}
	p.Case.Rows = append(p.Case.Rows, shallow("bank-upper"))
	if _, err := project.Validate(p); err == nil {
		t.Fatal("halves of unequal height were taken")
	}
	p.Case.Rows = append(p.Case.Rows, shallow("bank-lower"))
	if _, err := project.Validate(p); err != nil {
		t.Fatal(err)
	}
}
