package modulargridcsv_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/project"
)

const header = "ModulesRack.row,ModulesRack.col,Module.name,Module.te,Module.current5v,Module.current_plus,Module.current_min,Module.depth,Module.is_passive,Module.vendor_id,Module.id,Module.Vendor.name\n"

func full(id, maker, model string, hp float64) project.Definition {
	return project.Definition{ID: id, Manufacturer: maker, Model: model, HP: hp, PanelHeightMM: 128.5,
		Ports: []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{}}
}

var library = []project.Definition{full("acme/osc", "Acme", "Osc", 8)}

func matcher() modulargridcsv.Matcher {
	return modulargridcsv.NewMatcher(modulargridcsv.KnownModules(library), nil)
}

func look(t *testing.T, rows string) modulargridcsv.Sheet {
	t.Helper()
	lines, err := modulargridcsv.Read([]byte(header + rows))
	if err != nil {
		t.Fatal(err)
	}
	return modulargridcsv.Look(lines, matcher())
}

func rack(rows, hp int) project.Case {
	c := project.Case{Name: "Case", GeometryConfidence: "drawn", Banks: []project.Bank{{ID: "b", Label: "Upright"}}, SourceNotes: []string{}}
	for i := range rows {
		c.Rows = append(c.Rows, project.Row{ID: fmt.Sprintf("r%d", i+1), BankID: "b", Label: "Row", CapacityHP: float64(hp), PitchMM: 133.35, OffsetMM: float64(i) * 133.35})
	}
	return c
}

func TestReadTakesWhatSpreadsheetsMakeOfTheFile(t *testing.T) {
	plain := header + "1,1,Osc,8,0,20,5,25,,1,2,Acme\n"
	for name, text := range map[string]string{
		"crlf and bom": "\ufeff" + strings.ReplaceAll(plain, "\n", "\r\n"),
		"semicolons":   strings.ReplaceAll(plain, ",", ";"),
	} {
		lines, err := modulargridcsv.Read([]byte(text))
		if err != nil || len(lines) != 1 || lines[0].Maker != "Acme" || *lines[0].Power.Plus12Ma != 20 {
			t.Errorf("%s: %+v %v", name, lines, err)
		}
	}
	if lines, err := modulargridcsv.Read([]byte(header)); err != nil || len(lines) != 0 {
		t.Errorf("empty rack: %v %v", lines, err)
	}
	for name, text := range map[string]string{
		"another file":  "a,b\n1,2\n",
		"picture":       "\x89PNG\r\n",
		"cut off":       plain + "1,9,Os",
		"no width":      header + "1,1,Osc,,0,0,0,,,1,2,Acme\n",
		"row zero":      header + "0,1,Osc,8,0,0,0,,,1,2,Acme\n",
		"open quoting":  header + "1,1,\"Osc,8\n",
		"empty content": "",
	} {
		if _, err := modulargridcsv.Read([]byte(text)); err == nil {
			t.Errorf("%s was read", name)
		}
	}
}

// As the real export writes them: quotes only around names with a space, and nothing at all where nothing is known.
func TestReadTakesTheEmptyFieldsOfARealExport(t *testing.T) {
	lines, err := modulargridcsv.Read([]byte(header +
		"1,1,Osc,8,0,82,17,38,0,80,1001,Acme\n" +
		"1,9,\"Fold Jr - Black\",6,,55,55,35,0,223,1002,\"Acme Audio\"\n" +
		"1,15,\"Passive Split\",2,,,,20,1,82,1003,Other/unknown\n" +
		"1,17,Link,6,,,,,1,82,1004,Acme\n"))
	if err != nil || len(lines) != 4 {
		t.Fatal(len(lines), err)
	}
	if fold := lines[1]; fold.Name != "Fold Jr - Black" || fold.Maker != "Acme Audio" || fold.Power == nil || *fold.Power.Plus5Ma != 0 {
		t.Errorf("%+v", fold)
	}
	if split, link := lines[2], lines[3]; !split.IsPassive || split.Power != nil || split.DepthMM != 20 || link.DepthMM != 0 {
		t.Errorf("%+v %+v", split, link)
	}
}

func TestEmptyFiveVoltIsNoneWhereTheOtherRailsAreGiven(t *testing.T) {
	lines, err := modulargridcsv.Read([]byte(header + "1,1,A,2,,20,10,,,,,M\n1,3,B,2,,,,,,,,M\n"))
	if err != nil {
		t.Fatal(err)
	}
	if p := lines[0].Power; p.Plus5Ma == nil || *p.Plus5Ma != 0 {
		t.Errorf("+5 V: %v", p.Plus5Ma)
	}
	if lines[1].Power != nil {
		t.Errorf("a module without any figure got one: %+v", lines[1].Power)
	}
}

func TestBuildKeepsEveryModule(t *testing.T) {
	sheet := look(t, strings.Join([]string{
		"1,1,Osc,8,,,,,,,,Acme",
		"1,5,Over,4,,,,,,,,Nobody",    // lies on the first
		"1,20,Half,2.5,,,,,,,,Nobody", // after a gap, fractional
		"1,80,Beyond,8,,,,,,,,Nobody", // past 84 HP
		"2,1,Osc,8,,,,,,,,Acme",
		"3,1,Unnamed,4,,10,,30,,,,",
	}, "\n")+"\n")
	p, err := modulargridcsv.Build(sheet, nil, rack(2, 84), project.Blank(), library)
	if err != nil {
		t.Fatal(err)
	}
	p.Name = "Test"
	if _, err := project.Validate(p); err != nil {
		t.Fatal(err)
	}
	if len(p.Instances) != 6 || len(p.Case.Placements) != 3 {
		t.Fatalf("%d modules, %d placed: %+v", len(p.Instances), len(p.Case.Placements), p.Case.Placements)
	}
	for i, want := range []project.Placement{{RowID: "r1", XHP: 0}, {RowID: "r1", XHP: 19}, {RowID: "r2", XHP: 0}} {
		got := p.Case.Placements[i]
		if got.RowID != want.RowID || got.XHP != want.XHP {
			t.Errorf("placement %d: %+v", i, got)
		}
	}
	if len(p.Definitions) != 5 {
		t.Errorf("one definition per module type, got %d", len(p.Definitions))
	}
}

func TestOneUnitRowsAreLeftOut(t *testing.T) {
	sheet := look(t, "1,1,Osc,8,,,,,,,,Acme\n2,1,Stereo Out 1U,10,,,,,,,,Acme\n2,11,Noise 1U,10,,,,,,,,Acme\n2,21,Tile,4,,,,,,,,Acme\n3,1,Osc,8,,,,,,,,Acme\n3,9,1U to 3U Adapter,20,,,,,,,,Acme\n")
	left := 0
	for _, item := range sheet.Items {
		if item.Status == modulargridcsv.LeftOut {
			left++
		}
	}
	if left != 3 || sheet.Rows != 2 || sheet.WidestHP != 28 {
		t.Fatalf("left %d, rows %d, widest %v", left, sheet.Rows, sheet.WidestHP)
	}
}

func TestAChoiceHoldsForAllAlikeAndAPlainPanelLaterBecomesTheModule(t *testing.T) {
	sheet := look(t, "1,1,Oscillat,8,,30,10,40,,,,Acme\n1,9,Oscillat,8,,30,10,40,,,,Acme\n1,17,Later,6,,30,,,,,,Acme\n")
	chosen := map[string]modulargridcsv.Choice{sheet.Items[0].Kind: {DefinitionID: "acme/osc"}}
	p, err := modulargridcsv.Build(sheet, chosen, rack(1, 84), project.Blank(), library)
	if err != nil {
		t.Fatal(err)
	}
	if p.Instances[0].DefinitionID != "acme/osc" || p.Instances[1].DefinitionID != "acme/osc" {
		t.Fatalf("choice not taken: %+v", p.Instances)
	}
	if got := modulargridcsv.Upgrades(p, matcher(), library); len(got) != 0 {
		t.Fatalf("nothing to upgrade yet: %+v", got)
	}
	later := append(library, full("acme/later", "Acme", "Later", 6))
	got := modulargridcsv.Upgrades(p, modulargridcsv.NewMatcher(modulargridcsv.KnownModules(p.Definitions, later), nil), later)
	if len(got) != 1 || got[0].Definition.ID != "acme/later" || got[0].StandInID != p.Instances[2].DefinitionID {
		t.Fatalf("upgrades: %+v", got)
	}
}

func TestAKnown1UModuleBringsItsRow(t *testing.T) {
	tile := full("acme/tile", "Acme", "Buttons 1U", 6)
	tile.PanelHeightMM = 43.18
	known := []project.Definition{library[0], tile}
	lines, err := modulargridcsv.Read([]byte(header + "1,1,Buttons 1U,6,,,,,,,,Acme\n1,7,Noise 1U,6,,,,,,,,Acme\n2,1,Osc,8,,,,,,,,Acme\n3,1,Lonely 1U,6,,,,,,,,Acme\n"))
	if err != nil {
		t.Fatal(err)
	}
	sheet := modulargridcsv.Look(lines, modulargridcsv.NewMatcher(modulargridcsv.KnownModules(known), nil))
	if sheet.Rows != 2 || sheet.Formats[0].Format != project.FormatPulpLogic || sheet.Formats[1].Format != project.Format3U {
		t.Fatalf("rows %+v", sheet.Formats)
	}
	// The 1U row of the case is below its 3U row here; rows find their own format wherever it is.
	into := rack(2, 84)
	into.Rows[1].Format, into.Rows[1].PitchMM = project.FormatPulpLogic, project.ShallowPitchMM
	p, err := modulargridcsv.Build(sheet, nil, into, project.Blank(), known)
	if err != nil {
		t.Fatal(err)
	}
	p.Name = "Test"
	if issues := project.PlacementIssues(p); len(issues) != 0 {
		t.Fatal(issues)
	}
	var places []string
	for _, x := range p.Case.Placements {
		places = append(places, x.RowID)
	}
	// Both of the 1U row, the unknown one as a plain panel; the row with only an unknown 1U module is no row.
	if fmt.Sprint(places) != "[r2 r2 r1]" || len(p.Instances) != 3 {
		t.Fatalf("%v %+v", places, p.Instances)
	}
}
