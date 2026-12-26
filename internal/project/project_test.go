package project

import (
	"bytes"
	"encoding/json"
	"math"
	"strings"
	"testing"
)

func fixture() Project {
	return Project{Version: 1, Name: "test", Definitions: []Definition{{ID: "osc", Manufacturer: "M", Model: "Osc", Variant: "v1", HP: 4, PanelHeightMM: 128, Ports: []Port{{ID: "out", Label: "Out", XMM: 10, YMM: 10, Direction: "out"}}, Controls: []Control{{ID: "frequency", Label: "Frequency", XMM: 10, YMM: 20, Kind: "knob", Min: floatPtr(0), Max: floatPtr(1)}}, Sources: []Source{}}}, Instances: []Instance{{ID: "osc1", DefinitionID: "osc", Status: "owned", Values: map[string]any{}, Settings: map[string]any{"track1Cv1": "-5..+5 V"}}, {ID: "osc2", DefinitionID: "osc", Status: "owned", Values: map[string]any{}}}, Case: Case{Name: "case", Banks: []Bank{{ID: "bank", Label: "Bank"}}, Rows: []Row{{ID: "row", BankID: "bank", Label: "Row", CapacityHP: 12, PitchMM: 133.35, OffsetMM: 0}}, Placements: []Placement{{InstanceID: "osc1", RowID: "row", XHP: 0}, {InstanceID: "osc2", RowID: "row", XHP: 8}}, SourceNotes: []string{}, GeometryConfidence: "measured"}, Patch: Patch{Connections: []Connection{{ID: "c1", From: Endpoint{InstanceID: "osc1", PortID: "out"}, To: Endpoint{InstanceID: "osc2", PortID: "out"}}}, Paths: []Path{{ID: "pitch", Label: "Pitch", Annotation: "", Color: "#83bbff", ConnectionIDs: []string{"c1"}}, {ID: "audio", Label: "Audio", Annotation: "", Color: "#fd985f", ConnectionIDs: []string{"c1"}}}}}
}
func floatPtr(v float64) *float64 { return &v }

func TestDefinitionValidationSlotGeometry(t *testing.T) {
	definition := func(c Control) Definition {
		c.ID, c.Label = "c", "C"
		return Definition{ID: "d", Manufacturer: "m", Model: "n", HP: 4, PanelHeightMM: 128.5, Ports: []Port{}, Controls: []Control{c}, Sources: []Source{}}
	}
	for _, c := range []Control{
		{Kind: "fader"},
		{Kind: "fader", TravelMM: 35.6, Axis: "horizontal"},
		{Kind: "switch", PhysicalType: "slide", TravelMM: 6.1},
		{Kind: "switch", PhysicalType: "slide"},
	} {
		if err := ValidateDefinition(definition(c)); err != nil {
			t.Fatalf("%+v should validate: %v", c, err)
		}
	}
	for _, c := range []Control{
		{Kind: "knob", TravelMM: 20},
		{Kind: "switch", TravelMM: 8},
		{Kind: "knob", Axis: "horizontal"},
		{Kind: "button", PhysicalType: "slide"},
		{Kind: "fader", Axis: "vertical"},
		{Kind: "fader", TravelMM: -1},
		{Kind: "fader", TravelMM: 201},
		{Kind: "fader", TravelMM: math.NaN()},
	} {
		if err := ValidateDefinition(definition(c)); err == nil {
			t.Fatalf("%+v should be rejected", c)
		}
	}
}

func TestDefinitionValidationPhysicalTypesAndLocalConstraints(t *testing.T) {
	p := fixture()
	invalidID := p.Definitions[0]
	invalidID.ID = "../bad"
	if err := ValidateDefinition(invalidID); err == nil {
		t.Fatal("invalid definition ID should be rejected")
	}
	d := p.Definitions[0]
	// Empty is the legacy representation; identifiers remain independently namespaced.
	d.Controls[0].ID = d.Ports[0].ID
	if err := ValidateDefinition(d); err != nil {
		t.Fatalf("legacy physical type and cross-kind ID reuse should validate: %v", err)
	}
	for _, physicalType := range []PortType{PortJack, PortContact} {
		d.Ports[0].PhysicalType = physicalType
		if err := ValidateDefinition(d); err != nil {
			t.Fatalf("physical type %q should validate: %v", physicalType, err)
		}
	}
	d.Ports[0].PhysicalType = "banana"
	if err := ValidateDefinition(d); err == nil {
		t.Fatal("unsupported physical type should be rejected")
	}

	d = p.Definitions[0]
	d.Controls[0].XMM = d.HP*5.08 + 1
	if err := ValidateDefinition(d); err == nil {
		t.Fatal("definition-local control geometry constraint was not enforced")
	}
}

func TestPhysicalBindingValidation(t *testing.T) {
	definitionWithBinding := func(binding *PhysicalBinding) Definition {
		d := fixture().Definitions[0]
		d.Controls = []Control{
			{ID: "cvType", Label: "CV Type", XMM: 10, YMM: 20, Kind: "button", PhysicalBinding: binding},
			{ID: "stageButton8", Label: "Stage 8", XMM: 10, YMM: 20, Kind: "button"},
			{ID: "alt", Label: "ALT", XMM: 10, YMM: 20, Kind: "knob"},
		}
		return d
	}
	binding := &PhysicalBinding{ActuatorControlID: "stageButton8", ModifierControlID: "alt"}
	if err := ValidateDefinition(definitionWithBinding(binding)); err != nil {
		t.Fatalf("valid same-definition unbound controls rejected: %v", err)
	}
	if err := ValidateDefinition(definitionWithBinding(nil)); err != nil {
		t.Fatalf("optional absent binding rejected: %v", err)
	}

	invalid := []struct {
		name     string
		controls []Control
	}{
		{"missing actuator", definitionWithBinding(&PhysicalBinding{ModifierControlID: "alt"}).Controls},
		{"missing modifier", definitionWithBinding(&PhysicalBinding{ActuatorControlID: "stageButton8"}).Controls},
		{"same references", definitionWithBinding(&PhysicalBinding{ActuatorControlID: "alt", ModifierControlID: "alt"}).Controls},
		{"self reference", definitionWithBinding(&PhysicalBinding{ActuatorControlID: "cvType", ModifierControlID: "alt"}).Controls},
		{"dangling reference", definitionWithBinding(&PhysicalBinding{ActuatorControlID: "missing", ModifierControlID: "alt"}).Controls},
	}
	controls := definitionWithBinding(binding).Controls
	controls[1].PhysicalBinding = &PhysicalBinding{ActuatorControlID: "cvType", ModifierControlID: "alt"}
	invalid = append(invalid, struct {
		name     string
		controls []Control
	}{"nested reference", controls})
	for _, test := range invalid {
		t.Run(test.name, func(t *testing.T) {
			d := fixture().Definitions[0]
			d.Controls = test.controls
			if err := ValidateDefinition(d); err == nil {
				t.Fatal("invalid physical binding accepted")
			}
		})
	}
}

func TestPhysicalBindingJSONRoundTrip(t *testing.T) {
	d := fixture().Definitions[0]
	d.Controls = []Control{
		{ID: "cvType", Label: "CV Type", XMM: 10, YMM: 20, Kind: "button", PhysicalBinding: &PhysicalBinding{ActuatorControlID: "stageButton8", ModifierControlID: "alt"}},
		{ID: "stageButton8", Label: "Stage 8", XMM: 10, YMM: 20, Kind: "button"},
		{ID: "alt", Label: "ALT", XMM: 10, YMM: 20, Kind: "button"},
	}
	data, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	var decoded Definition
	if err := json.Unmarshal(data, &decoded); err != nil {
		t.Fatal(err)
	}
	binding := decoded.Controls[0].PhysicalBinding
	if binding == nil || binding.ActuatorControlID != "stageButton8" || binding.ModifierControlID != "alt" {
		t.Fatalf("physical binding did not survive JSON round trip: %#v", binding)
	}
}

func TestRotarySelectorValidation(t *testing.T) {
	p := fixture()
	c := Control{ID: "selector", Label: "Selector", Kind: "switch", PhysicalType: "rotary-selector", Min: floatPtr(-1), Max: floatPtr(1), Step: floatPtr(0.5)}
	p.Definitions[0].Controls = []Control{c}
	for _, value := range []any{-1.0, -0.5, 0.0, 1.0} {
		p.Definitions[0].Controls[0].Default = value
		if err := ValidateDefinition(p.Definitions[0]); err != nil {
			t.Fatalf("valid selector default %v rejected: %v", value, err)
		}
		if err := ValidateControlValue(c, value); err != nil {
			t.Fatalf("valid selector value %v rejected: %v", value, err)
		}
	}
	for _, value := range []any{0.3, 2.0, "0.5"} {
		if err := ValidateControlValue(c, value); err == nil {
			t.Fatalf("invalid selector value %v accepted", value)
		}
	}
	p.Instances[0].Values = map[string]any{"selector": 0.3}
	if _, err := Validate(p); err == nil {
		t.Fatal("off-step saved selector value accepted")
	}
	for _, invalid := range []Control{
		{ID: "x", Label: "X", Kind: "button", PhysicalType: "toggle"},
		{ID: "x", Label: "X", Kind: "switch", PhysicalType: "rotary-selector", Min: floatPtr(0), Max: floatPtr(1)},
	} {
		d := fixture().Definitions[0]
		d.Controls = []Control{invalid}
		if err := ValidateDefinition(d); err == nil {
			t.Fatalf("invalid descriptor accepted: %+v", invalid)
		}
	}
}

func TestPanelAssetOriginalFrameValidationAndHistoricalEnvelope(t *testing.T) {
	p := fixture()
	// Legacy assets have no original-source lineage and remain valid.
	if err := ValidateDefinition(p.Definitions[0]); err != nil {
		t.Fatalf("legacy definition should validate: %v", err)
	}
	frame := &PanelAssetOriginalFrame{
		SourceSHA256:         strings.Repeat("a", 64),
		SourceSizePx:         SizePx{Width: 200, Height: 100},
		CropPx:               RectPx{X: 20, Y: 10, Width: 100, Height: 50},
		SourceOrientationDeg: 90,
		EnvelopeMM:           SizeMm{Width: 30, Height: 120},
		FaceRectMM:           RectMm{X: 2, Y: 3, Width: 25, Height: 110},
	}
	p.Definitions[0].PanelAsset = &Asset{Path: "panels/panel.png", Source: Source{URL: "https://example.com/source.png"}, OriginalFrame: frame}
	if err := ValidateDefinition(p.Definitions[0]); err != nil {
		t.Fatalf("valid original frame should validate: %v", err)
	}
	// Resizing the current definition must not rewrite or invalidate the historical envelope.
	p.Definitions[0].HP = 8
	p.Definitions[0].PanelHeightMM = 240
	if err := ValidateDefinition(p.Definitions[0]); err != nil {
		t.Fatalf("valid historical frame should survive definition resize: %v", err)
	}

	cases := []struct {
		name   string
		mutate func(*PanelAssetOriginalFrame)
	}{
		{"sha length", func(f *PanelAssetOriginalFrame) { f.SourceSHA256 = "abc" }},
		{"sha hex", func(f *PanelAssetOriginalFrame) { f.SourceSHA256 = strings.Repeat("g", 64) }},
		{"sha case", func(f *PanelAssetOriginalFrame) { f.SourceSHA256 = strings.Repeat("A", 64) }},
		{"source size", func(f *PanelAssetOriginalFrame) { f.SourceSizePx.Width = 0 }},
		{"fractional intrinsic size", func(f *PanelAssetOriginalFrame) { f.SourceSizePx.Width = 200.5 }},
		{"crop bounds", func(f *PanelAssetOriginalFrame) { f.CropPx.X = 101 }},
		{"orientation", func(f *PanelAssetOriginalFrame) { f.SourceOrientationDeg = 45 }},
		{"face bounds", func(f *PanelAssetOriginalFrame) { f.FaceRectMM.X = 6 }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			definition := p.Definitions[0]
			badFrame := *frame
			tc.mutate(&badFrame)
			asset := *definition.PanelAsset
			asset.OriginalFrame = &badFrame
			definition.PanelAsset = &asset
			if err := ValidateDefinition(definition); err == nil {
				t.Fatal("invalid original frame was accepted")
			}
		})
	}
	definition := fixture().Definitions[0]
	definition.ModelAsset = &Asset{Path: "models/model.png", Source: Source{URL: "https://example.com/model.png"}, OriginalFrame: frame}
	if err := ValidateDefinition(definition); err == nil {
		t.Fatal("original panel frame should be rejected on model assets")
	}
}

func TestDefinitionReferencesRemainProjectLevel(t *testing.T) {
	p := fixture()
	if err := ValidateDefinition(p.Definitions[0]); err != nil {
		t.Fatalf("definition should validate independently: %v", err)
	}
	p.Instances[0].DefinitionID = "missing"
	if _, err := Validate(p); err == nil {
		t.Fatal("project-level missing definition reference should be rejected")
	}
}

func TestPanelAssetAllowsOnlyFullyEmptyUnknownSource(t *testing.T) {
	definition := fixture().Definitions[0]
	definition.PanelAsset = &Asset{Path: "panels/photo.png"}
	if err := ValidateDefinition(definition); err != nil {
		t.Fatalf("empty panel provenance should be valid for a safe local asset: %v", err)
	}

	definition.PanelAsset.Source = Source{URL: "https://maker.example/panel.png", Label: "Maker panel", License: "CC BY 4.0"}
	if err := ValidateDefinition(definition); err != nil {
		t.Fatalf("safe populated panel provenance should remain valid: %v", err)
	}

	for _, source := range []Source{
		{URL: "file:///tmp/panel.png"},
		{URL: "/tmp/panel.png"},
		{Label: "A label without a source URL"},
		{License: "A license without a source URL"},
	} {
		definition.PanelAsset.Source = source
		if err := ValidateDefinition(definition); err == nil {
			t.Fatalf("invalid populated panel provenance accepted: %#v", source)
		}
	}

	definition.PanelAsset = &Asset{Path: "../../secret.png"}
	if err := ValidateDefinition(definition); err == nil {
		t.Fatal("empty panel provenance must not bypass asset path validation")
	}

	definition.PanelAsset = nil
	definition.ModelAsset = &Asset{Path: "models/unit.glb"}
	if err := ValidateDefinition(definition); err == nil {
		t.Fatal("empty provenance exception must not apply to model assets")
	}

	definition.ModelAsset = nil
	definition.Sources = []Source{{Label: "Definition sources remain strict"}}
	if err := ValidateDefinition(definition); err == nil {
		t.Fatal("empty panel provenance exception must not allow a definition source without a URL")
	}
}

func TestEmptyPanelSourceSurvivesCanonicalJSONRoundTrip(t *testing.T) {
	p := fixture()
	p.Definitions[0].PanelAsset = &Asset{Path: "panels/photo.png"}
	first, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	var encoded struct {
		Definitions []struct {
			PanelAsset struct {
				Source map[string]any `json:"source"`
			} `json:"panelAsset"`
		} `json:"definitions"`
	}
	if err := json.Unmarshal(first, &encoded); err != nil {
		t.Fatal(err)
	}
	source := encoded.Definitions[0].PanelAsset.Source
	if source["url"] != "" || source["label"] != "" {
		t.Fatalf("zero Source did not keep its canonical JSON shape: %#v", source)
	}
	if _, ok := source["license"]; ok {
		t.Fatalf("empty optional license should remain omitted: %#v", source)
	}

	decoded, err := DecodeJSON(first)
	if err != nil {
		t.Fatalf("canonical empty Source should validate after JSON decoding: %v", err)
	}
	if decoded.Definitions[0].PanelAsset.Source != (Source{}) {
		t.Fatalf("decoded empty Source changed: %#v", decoded.Definitions[0].PanelAsset.Source)
	}
	second, err := json.Marshal(decoded)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(first, second) {
		t.Fatal("canonical empty Source JSON changed after decode/re-encode")
	}

	var root map[string]json.RawMessage
	if err := json.Unmarshal(first, &root); err != nil {
		t.Fatal(err)
	}
	var definitions []json.RawMessage
	if err := json.Unmarshal(root["definitions"], &definitions); err != nil {
		t.Fatal(err)
	}
	var definition map[string]json.RawMessage
	if err := json.Unmarshal(definitions[0], &definition); err != nil {
		t.Fatal(err)
	}
	var panelAsset map[string]json.RawMessage
	if err := json.Unmarshal(definition["panelAsset"], &panelAsset); err != nil {
		t.Fatal(err)
	}
	delete(panelAsset, "source")
	definition["panelAsset"], err = json.Marshal(panelAsset)
	if err != nil {
		t.Fatal(err)
	}
	definitions[0], err = json.Marshal(definition)
	if err != nil {
		t.Fatal(err)
	}
	root["definitions"], err = json.Marshal(definitions)
	if err != nil {
		t.Fatal(err)
	}
	omittedSourceJSON, err := json.Marshal(root)
	if err != nil {
		t.Fatal(err)
	}
	omittedSource, err := DecodeJSON(omittedSourceJSON)
	if err != nil {
		t.Fatalf("omitted panel source should decode as the zero value: %v", err)
	}
	if omittedSource.Definitions[0].PanelAsset.Source != (Source{}) {
		t.Fatalf("omitted panel source did not decode to the zero value: %#v", omittedSource.Definitions[0].PanelAsset.Source)
	}
}

func TestPanelAssetRegistrationIsOptionalAndTyped(t *testing.T) {
	p := fixture()
	p.Definitions[0].PanelAsset = &Asset{
		Path:         "panels/photo.png",
		Source:       Source{URL: "https://example.com/panel.png"},
		Registration: AssetRegistrationMapped,
	}
	if _, err := Validate(p); err != nil {
		t.Fatalf("mapped panel asset should be valid: %v", err)
	}
	p.Definitions[0].PanelAsset.Registration = AssetRegistration("approximate")
	if _, err := Validate(p); err == nil {
		t.Fatal("unsupported panel asset registration should be rejected")
	}
}
func TestRotationRoundTripPreservesPatchIdentityAndPlacement(t *testing.T) {
	p := fixture()
	if p.Instances[0].RotationDeg != 0 {
		t.Fatal("omitted rotation should have semantic zero default")
	}
	p.Instances[0].RotationDeg = 180
	p.Instances[0].Locked = true
	p.Instances[0].Notes = "Keep this module in the original signal path."
	data, err := EncodeYAML(p)
	if err != nil {
		t.Fatal(err)
	}
	got, err := DecodeYAML(data)
	if err != nil {
		t.Fatal(err)
	}
	if got.Instances[0].RotationDeg != 180 {
		t.Fatalf("explicit rotation was not persisted: %#v", got.Instances[0].RotationDeg)
	}
	if !got.Instances[0].Locked {
		t.Fatal("explicit lock was not persisted")
	}
	if got.Instances[0].Notes != p.Instances[0].Notes {
		t.Fatal("instance notes were not persisted")
	}
	if got.Instances[0].ID != "osc1" || got.Case.Placements[0] != p.Case.Placements[0] || got.Patch.Connections[0] != p.Patch.Connections[0] {
		t.Fatal("rotation changed instance identity, physical coordinates, or patch endpoints")
	}
	got.Instances[0].RotationDeg = 0
	got.Instances[0].Locked = false
	got.Instances[0].Notes = ""
	data, err = EncodeYAML(got)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "rotationDeg") || strings.Contains(string(data), "locked:") || strings.Contains(string(data), "notes:") {
		t.Fatal("zero rotation, unlocked default, and empty notes should be omitted from YAML")
	}
	for _, invalid := range []Rotation{-180, 360} {
		got.Instances[0].RotationDeg = invalid
		if _, err := Validate(got); err == nil {
			t.Fatalf("invalid rotation %d accepted", invalid)
		}
	}
}

func TestInstanceNotesUseUTF8ByteLimit(t *testing.T) {
	p := fixture()
	p.Instances[0].Notes = strings.Repeat("é", 2000)
	if _, err := Validate(p); err != nil {
		t.Fatalf("notes at 4000 UTF-8 bytes should validate: %v", err)
	}
	p.Instances[0].Notes = strings.Repeat("é", 2001)
	if _, err := Validate(p); err == nil {
		t.Fatal("notes over 4000 UTF-8 bytes should be rejected")
	}
}

func TestSourceNotesDoNotBecomeWarnings(t *testing.T) {
	p := fixture()
	p.Case.SourceNotes = []string{"Manufacturer dimensions documented"}
	warnings, e := Validate(p)
	if e != nil {
		t.Fatal(e)
	}
	if len(warnings) != 0 {
		t.Fatalf("source notes should not be API warnings: %v", warnings)
	}
	data, e := EncodeYAML(p)
	if e != nil {
		t.Fatal(e)
	}
	roundTrip, e := DecodeYAML(data)
	if e != nil {
		t.Fatal(e)
	}
	if len(roundTrip.Case.SourceNotes) != 1 || roundTrip.Case.SourceNotes[0] != p.Case.SourceNotes[0] {
		t.Fatalf("source notes were not persisted: %#v", roundTrip.Case.SourceNotes)
	}
}
func TestEmptyNamedPathRemainsValid(t *testing.T) {
	p := fixture()
	p.Patch.Paths[0].ConnectionIDs = []string{}
	if _, err := Validate(p); err != nil {
		t.Fatalf("empty named path should be valid after removing its final connection: %v", err)
	}
}

func TestRackWarningsSeparateOverlapAndSummedWidth(t *testing.T) {
	p := fixture()
	p.Case.Rows[0].CapacityHP = 6
	p.Case.Placements[1].XHP = 2
	warnings, e := Validate(p)
	if e != nil {
		t.Fatal(e)
	}
	joined := strings.Join(warnings, "\n")
	if !strings.Contains(joined, "overlap") || !strings.Contains(joined, "module widths sum") {
		t.Fatalf("expected distinct overlap and summed-width warnings, got %v", warnings)
	}
}
func TestStableEndpointsAndOverlappingPaths(t *testing.T) {
	p := fixture()
	if _, e := Validate(p); e != nil {
		t.Fatal(e)
	}
	p.Patch.Connections[0].To.PortID = "missing"
	if _, e := Validate(p); e == nil {
		t.Fatal("missing port reference accepted")
	}
	p = fixture()
	p.Patch.Paths[1].ConnectionIDs = []string{"missing"}
	if _, e := Validate(p); e == nil {
		t.Fatal("missing path connection accepted")
	}
}
func TestYAMLRoundTripUnknownFieldsAndUnsafeReferences(t *testing.T) {
	p := fixture()
	b, e := EncodeYAML(p)
	if e != nil {
		t.Fatal(e)
	}
	got, e := DecodeYAML(b)
	if e != nil {
		t.Fatal(e)
	}
	if len(got.Patch.Paths) != 2 || got.Instances[0].Settings["track1Cv1"] != "-5..+5 V" {
		t.Fatalf("round-trip lost paths/settings: %#v", got)
	}
	if _, e = DecodeYAML(append(b, []byte("\nunknownField: true\n")...)); e == nil {
		t.Fatal("unknown top-level field accepted")
	}
	p.Definitions[0].PanelAsset = &Asset{Path: "../../secret", Source: Source{URL: "https://example.com"}}
	if _, e = Validate(p); e == nil {
		t.Fatal("unsafe asset path accepted")
	}
}
func TestSourceOnlyAndExternalPlacementStatus(t *testing.T) {
	p := fixture()
	p.Instances[1].Status = "source-only"
	p.Case.Placements = p.Case.Placements[:1]
	p.Patch.Connections = []Connection{}
	p.Patch.Paths = []Path{}
	warnings, e := Validate(p)
	if e != nil {
		t.Fatalf("unplaced source-only import rejected: %v", e)
	}
	if len(warnings) != 0 {
		t.Fatalf("unplaced source-only import warned: %v", warnings)
	}
	p.Case.Placements = append(p.Case.Placements, Placement{InstanceID: "osc2", RowID: "row", XHP: 8})
	if _, e := Validate(p); e == nil {
		t.Fatal("source-only instance with physical rack placement accepted")
	}
	p.Case.Placements = p.Case.Placements[:1]
	p.Patch.Connections = append(p.Patch.Connections, Connection{ID: "source-only-cable", From: Endpoint{InstanceID: "osc1", PortID: "out"}, To: Endpoint{InstanceID: "osc2", PortID: "out"}})
	if _, e := Validate(p); e == nil {
		t.Fatal("source-only instance used as cable endpoint accepted")
	}
	p = fixture()
	p.Instances[1].Status = "external"
	if _, e := Validate(p); e == nil {
		t.Fatal("external instance with physical rack placement accepted")
	}
}
func TestCaseSpecificationAndSourceSafety(t *testing.T) {
	p := fixture()
	p.Case.Specification = &CaseSpecification{Manufacturer: "Case From Lake", Model: "Custom 15U", Finish: "black", OpenMM: Dimensions3{WidthMM: 700, HeightMM: 500, DepthMM: 500}, ClosedMM: Dimensions3{WidthMM: 700, HeightMM: 500, DepthMM: 150}, PowerSupplyCount: 1, PowerSupplyLabel: "AC", BusBoardCount: 1}
	p.Definitions[0].Sources = []Source{{URL: "https://example.org/manual", Label: "Manual"}}
	if _, e := Validate(p); e != nil {
		t.Fatal(e)
	}
	p.Case.Specification.BusBoardCount = -1
	if _, e := Validate(p); e == nil {
		t.Fatal("negative bus board count accepted")
	}
	p = fixture()
	p.Definitions[0].Sources = []Source{{URL: "https://example.org/manual#token=secret", Label: "Manual"}}
	if _, e := Validate(p); e == nil {
		t.Fatal("secret fragment accepted")
	}
	p.Definitions[0].Sources[0].URL = "https://example.org/\u0001manual"
	if _, e := Validate(p); e == nil {
		t.Fatal("URL control character accepted")
	}
}
func TestValidateValueMapsAndYAMLDocuments(t *testing.T) {
	p := fixture()
	p.Instances[0].Values = map[string]any{"not-a-control": 1.0}
	if _, e := Validate(p); e == nil {
		t.Fatal("unknown physical control accepted")
	}
	p = fixture()
	b, e := EncodeYAML(p)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = DecodeYAML([]byte(strings.TrimSpace(string(b)) + "\n---\n" + strings.TrimSpace(string(b)))); e == nil {
		t.Fatal("multiple YAML documents accepted")
	}
}

func TestCablesAndTagsAreOnlyDrawnInHexColours(t *testing.T) {
	cabled := func(cable, tag string) Project {
		p := Fixture()
		p.Patch.Connections = []Connection{{ID: "c", From: Endpoint{InstanceID: "osc1", PortID: "out"}, To: Endpoint{InstanceID: "osc2", PortID: "out"}, Color: cable}}
		p.Patch.Paths = []Path{{ID: "t", Color: tag, ConnectionIDs: []string{"c"}}}
		return p
	}
	for _, color := range []string{"", "#fa8", "#fa82a2", "#fa82a280"} {
		if _, err := Validate(cabled(color, color)); err != nil {
			t.Errorf("colour %q refused: %v", color, err)
		}
	}
	for _, color := range []string{"red", "#fa82a", "url(https://example.com/x)", "#fff;x:y"} {
		if _, err := Validate(cabled(color, "")); err == nil {
			t.Errorf("cable colour %q accepted", color)
		}
		if _, err := Validate(cabled("", color)); err == nil {
			t.Errorf("tag colour %q accepted", color)
		}
	}
}
