package project

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

func TestUpgradeTurnsContactPortsIntoTouchPointsAndLeavesOutTheirCables(t *testing.T) {
	cable := func(id, from, to string) Connection {
		return Connection{ID: id, From: Endpoint{InstanceID: "a", PortID: from}, To: Endpoint{InstanceID: "a", PortID: to}}
	}
	shared := []Port{{ID: "out", Label: "Out"}, {ID: "pad", Label: "Pad", PhysicalType: "contact", DiameterMM: 6}, {ID: "in", Label: "In"}}
	p := Project{
		Definitions: []Definition{{ID: "d", Ports: shared}},
		Instances:   []Instance{{ID: "a", DefinitionID: "d"}},
		Patch: Patch{
			Connections: []Connection{cable("keep", "out", "in"), cable("drop", "pad", "in")},
			Paths:       []Path{{ID: "tag", ConnectionIDs: []string{"keep", "drop"}}},
		},
	}
	Upgrade(&p)
	d := p.Definitions[0]
	if len(d.Ports) != 2 || len(d.Controls) != 1 || d.Controls[0].Kind != KindTouchPoint || !d.TouchPoint("pad") || d.Controls[0].DiameterMM != 6 {
		t.Fatalf("definition: %+v", d)
	}
	if shared[1].ID != "pad" {
		t.Fatal("the ports of the earlier form were changed")
	}
	if len(p.Patch.Connections) != 1 || p.Patch.Connections[0].ID != "keep" || !slices.Equal(p.Patch.Paths[0].ConnectionIDs, []string{"keep"}) {
		t.Fatalf("patch: %+v", p.Patch)
	}
}

func TestAScreenSavedWithoutAColourStillOpens(t *testing.T) {
	saved := `{"id":"d","manufacturer":"m","model":"n","hp":4,"panelHeightMm":128.5,"ports":[],"controls":[],"sources":[],
		"screens":[{"x":1,"y":10,"width":8,"height":6}]}`
	var d Definition
	decoder := json.NewDecoder(strings.NewReader(saved))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&d); err != nil {
		t.Fatal(err)
	}
	if err := ValidateDefinition(d); err != nil {
		t.Fatal(err)
	}
	if want := (Display{X: 1, Y: 10, Width: 8, Height: 6}); len(*d.Screens) != 1 || (*d.Screens)[0] != want {
		t.Fatalf("screens: %+v", *d.Screens)
	}
}

func TestARowWrittenBackWithoutItsFormatIsAOneURowAgain(t *testing.T) {
	row := func(id string, pitch float64) Row { return Row{ID: id, PitchMM: pitch} }
	p := Project{
		Definitions: []Definition{{ID: "tile", PanelHeightMM: PulpLogicPanelMM}, {ID: "voice", PanelHeightMM: 128.5}},
		Instances:   []Instance{{ID: "a", DefinitionID: "tile"}, {ID: "b", DefinitionID: "voice"}},
		Case: Case{
			Rows:       []Row{row("empty", ShallowPitchMM), row("used", ShallowPitchMM), row("tall", PitchMM)},
			Placements: []Placement{{InstanceID: "a", RowID: "used"}, {InstanceID: "b", RowID: "tall"}},
		},
	}
	Upgrade(&p)
	got := []RowFormat{p.Case.Rows[0].Format, p.Case.Rows[1].Format, p.Case.Rows[2].Format}
	if !slices.Equal(got, []RowFormat{FormatPulpLogic, FormatPulpLogic, Format3U}) {
		t.Fatalf("formats: %v", got)
	}
}

func TestExternalGearOfAnEarlierFileLiesOnTheDeskWithItsCables(t *testing.T) {
	saved := fixture()
	saved.Instances[1].Status = "external"
	saved.Case.Placements = saved.Case.Placements[:1]
	data, err := json.Marshal(saved)
	if err != nil {
		t.Fatal(err)
	}
	p, err := DecodeJSON(data)
	if err != nil {
		t.Fatal(err)
	}
	if got := p.Instances[1].Status; got != StatusOffRack {
		t.Fatalf("status: %q", got)
	}
	if len(p.Patch.Connections) != len(saved.Patch.Connections) || len(p.Patch.Paths) != len(saved.Patch.Paths) {
		t.Fatalf("patch: %+v", p.Patch)
	}
}
