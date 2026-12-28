package sharelink_test

import (
	"bytes"
	"compress/flate"
	"encoding/base64"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
	"github.com/devboy/stellwerk/internal/sharelink"
)

func module(id string, ports ...string) project.Definition {
	low, high := 0.0, 10.0
	d := project.Definition{ID: id, Manufacturer: "Maker", Model: strings.TrimPrefix(id, "maker/"), HP: 8, PanelHeightMM: 128.5, Ports: []project.Port{}, Sources: []project.Source{},
		Controls: []project.Control{{ID: "gain", Label: "Gain", Kind: "knob", XMM: 10, YMM: 30, Min: &low, Max: &high}}}
	for i, port := range ports {
		d.Ports = append(d.Ports, project.Port{ID: port, Label: strings.ToUpper(port), XMM: 5, YMM: 90 + float64(i)*10, Direction: "unknown"})
	}
	return d
}

func rack() project.Project {
	p := project.Blank()
	p.Name = "Night Shift"
	p.Definitions = []project.Definition{module("maker/osc", "out"), module("maker/mine", "in", "out"), module("maker/unused", "in")}
	p.Instances = []project.Instance{
		{ID: "a", DefinitionID: "maker/osc", Variant: "black", Status: "owned", Values: map[string]any{"gain": 7.5}, Notes: "bought used", Settings: map[string]any{"mode": "fm"}},
		{ID: "b", DefinitionID: "maker/mine", Status: "planned", Values: map[string]any{}, RotationDeg: 180, Locked: true},
		{ID: "c", DefinitionID: "maker/osc", Status: "off-rack", Values: map[string]any{}},
	}
	p.Case = project.Case{Name: "Travel", Body: "lake", GeometryConfidence: "unmeasured", SourceNotes: []string{"measured at home"},
		Banks: []project.Bank{{ID: "bank", Label: "Bank", TiltDeg: 20}}, Rows: []project.Row{{ID: "top", BankID: "bank", Label: "Top", CapacityHP: 84, PitchMM: 133.35}},
		Placements: []project.Placement{{InstanceID: "a", RowID: "top", XHP: 0}, {InstanceID: "b", RowID: "top", XHP: 20}},
		Limits:     &project.CaseLimits{ModuleDepthMM: 40, SupplySource: &project.Source{URL: "https://example.com/supply", Label: "Sheet"}}}
	p.Patch.Connections = []project.Connection{{ID: "x", From: project.Endpoint{InstanceID: "a", PortID: "out"}, To: project.Endpoint{InstanceID: "b", PortID: "in"}, Color: "#ff0000", Annotation: "at noon"}}
	p.Patch.Paths = []project.Path{{ID: "t", Label: "Audio", Color: "#00ff00", Annotation: "main voice", ConnectionIDs: []string{"x"}}}
	return p
}

func encode(t *testing.T, p project.Project, published library.Library, notes bool) (string, []string) {
	t.Helper()
	code, standIns, err := sharelink.Encode(p, published, notes)
	if err != nil {
		t.Fatal(err)
	}
	return code, standIns
}

func decode(t *testing.T, code string, have library.Library) (project.Project, []string) {
	t.Helper()
	p, standIns, err := sharelink.Decode(code, have)
	if err != nil {
		t.Fatal(err)
	}
	return p, standIns
}

func TestARackGoesThereAndBackAsItWas(t *testing.T) {
	sent := rack()
	published := library.Library{sent.Definitions[0]}
	code, standIns := encode(t, sent, published, true)
	if len(standIns) != 1 || standIns[0] != "Maker mine" {
		t.Fatal(standIns)
	}
	got, missing := decode(t, code, published)
	if len(missing) != 1 || got.Name != "Night Shift" || got.Case.Body != "lake" || got.Case.Rows[0].Label != "Top" {
		t.Fatalf("%v %+v", missing, got.Case)
	}
	// What a link carries is the same again, however the ids in it are made.
	again, _ := encode(t, got, published, true)
	if again != code {
		t.Fatalf("not the same rack:\n%s\n%s", code, again)
	}
	mine := got.Instances[1]
	if mine.Status != "planned" || mine.RotationDeg != 180 || !mine.Locked || got.Case.Placements[1].XHP != 20 {
		t.Fatalf("%+v", mine)
	}
	if got.Instances[0].Variant != "black" || got.Instances[0].Values["gain"] != 7.5 || got.Instances[0].Settings["mode"] != "fm" || got.Instances[0].Notes != "bought used" {
		t.Fatalf("%+v", got.Instances[0])
	}
	if c := got.Patch.Connections[0]; c.Color != "#ff0000" || c.Annotation != "at noon" || got.Patch.Paths[0].Annotation != "main voice" {
		t.Fatalf("%+v", c)
	}
}

func TestNotesAndSourcesOnlyTravelWhenAskedFor(t *testing.T) {
	code, _ := encode(t, rack(), nil, false)
	got, _ := decode(t, code, nil)
	text, _ := project.EncodeYAML(got)
	for _, private := range []string{"bought used", "at noon", "main voice", "measured at home", "example.com"} {
		if strings.Contains(string(text), private) {
			t.Errorf("the link carried %q", private)
		}
	}
}

// What a link may carry is decided when it is read, not only when it is written.
func TestAReaderTakesNoSourcesFromALink(t *testing.T) {
	got, _ := decode(t, packed(`{"n":"x","m":[],"i":[],"c":{"name":"c","banks":[],"rows":[],"placements":[],"sourceNotes":["private"],"geometryConfidence":"x","limits":{"moduleDepthMm":40,"supplySource":{"url":"https://elsewhere.example/","label":"x"}}}}`), nil)
	if len(got.Case.SourceNotes) != 0 || got.Case.Limits.SupplySource != nil || got.Case.Limits.ModuleDepthMM != 40 {
		t.Fatalf("%+v %+v", got.Case, got.Case.Limits)
	}
}

func TestAModuleThatLacksAJackStandsIn(t *testing.T) {
	sent := rack()
	// The receiver's module of this id has no input.
	theirs := module("maker/mine", "out")
	code, _ := encode(t, sent, library.Library{sent.Definitions[0], sent.Definitions[1]}, false)
	got, standIns := decode(t, code, library.Library{sent.Definitions[0], theirs})
	if len(standIns) != 1 || got.Instances[1].DefinitionID == "maker/mine" {
		t.Fatalf("%v %+v", standIns, got.Instances[1])
	}
}

// packed is a link of this format with the given content.
func packed(content string) string {
	var buffer bytes.Buffer
	writer, _ := flate.NewWriter(&buffer, flate.BestCompression)
	writer.Write([]byte(content))
	writer.Close()
	return "1." + base64.RawURLEncoding.EncodeToString(buffer.Bytes())
}

func TestAHostileOrBrokenLinkIsRefused(t *testing.T) {
	good, _ := encode(t, rack(), nil, false)
	rows := `"c":{"name":"c","banks":[{"id":"b","label":"b"}],"rows":[{"id":"r","bankId":"b","label":"r","capacityHp":84,"pitchMm":133}],"placements":[],"sourceNotes":[],"geometryConfidence":"x"}`
	one := func(extra string) string {
		return `{"n":"x","m":[{"d":"a/b","w":4}],"i":[{"m":0` + extra + `}],` + rows + `}`
	}
	decode(t, packed(one("")), nil)
	for name, code := range map[string]string{
		"nothing":              "",
		"no version":           "abc",
		"version zero":         "0." + good[2:],
		"cut off":              good[:len(good)/2],
		"not base64":           "1.***",
		"not compressed":       "1.aGVsbG8",
		"not JSON":             packed("{"),
		"a second value":       packed(one("") + "{}"),
		"an unknown field":     packed(`{"n":"x","m":[],"i":[],"z":1,` + rows + `}`),
		"deeply nested":        packed(one(`,"k":{"a":` + strings.Repeat("[", 100000) + strings.Repeat("]", 100000) + `}`)),
		"nested values":        packed(one(`,"e":{"a":{"b":1}}`)),
		"a huge number":        packed(one(`,"p":{"r":0,"x":1e999}`)),
		"a row that isn't":     packed(one(`,"p":{"r":7,"x":0}`)),
		"a negative module":    packed(`{"n":"x","m":[],"i":[{"m":-1}],` + rows + `}`),
		"a cable to nothing":   packed(`{"n":"x","m":[],"i":[],"k":[{"a":{"i":0,"p":"a"},"b":{"i":1,"p":"b"}}],` + rows + `}`),
		"a script as a colour": packed(`{"n":"x","m":[{"d":"a/b","w":4}],"i":[{"m":0},{"m":0}],"k":[{"a":{"i":0,"p":"a"},"b":{"i":1,"p":"b"},"c":"url(javascript:alert(1))"}],` + rows + `}`),
		"a long name":          packed(`{"n":"` + strings.Repeat("x", 10000) + `","m":[],"i":[],` + rows + `}`),
		"too wide a module":    packed(`{"n":"x","m":[{"d":"a/b","w":100000}],"i":[{"m":0}],` + rows + `}`),
		"a path as an id":      packed(`{"n":"x","m":[{"d":"../../etc","w":4}],"i":[{"m":0}],` + rows + `}`),
		"a listed twice":       packed(`{"n":"x","m":[{"d":"a/b","w":4},{"d":"a/b","w":4}],"i":[],` + rows + `}`),
		"a decompression bomb": packed(`{"n":"` + strings.Repeat("x", 8<<20) + `"}`),
		"an endless code":      "1." + strings.Repeat("A", 1<<20),
	} {
		if _, _, err := sharelink.Decode(code, nil); !errors.Is(err, sharelink.ErrBroken) {
			t.Errorf("%s: %v", name, err)
		}
	}
	for _, code := range []string{fmt.Sprintf("%d.%s", sharelink.Format+1, good[2:]), "17.x"} {
		if _, _, err := sharelink.Decode(code, nil); !errors.Is(err, sharelink.ErrNewer) {
			t.Errorf("%s: %v", code[:3], err)
		}
	}
}

// A link must stay readable: this one was made by format 1 and may be in somebody's messages.
func TestALinkOfFormatOneStillOpens(t *testing.T) {
	p, _ := decode(t, "1."+base64.RawURLEncoding.EncodeToString(formatOne()), nil)
	if p.Name != "x" || len(p.Instances) != 1 || p.Case.Placements[0].XHP != 3 {
		t.Fatalf("%+v", p)
	}
}

func formatOne() []byte {
	data, _ := base64.RawURLEncoding.DecodeString(packed(`{"n":"x","m":[{"d":"a/b","w":4,"a":"A","o":"B","j":[{"d":"o","l":"Out","x":5,"y":100,"r":"out"}]}],"i":[{"m":0,"p":{"r":0,"x":3}}],"c":{"name":"c","banks":[{"id":"b","label":"b"}],"rows":[{"id":"r","bankId":"b","label":"r","capacityHp":84,"pitchMm":133}],"placements":[],"sourceNotes":[],"geometryConfidence":"x"}}`)[2:])
	return data
}

func TestASmallPatchedRackFitsIntoALink(t *testing.T) {
	public, err := data.Library()
	if err != nil {
		t.Fatal(err)
	}
	examples, err := data.Examples(public)
	if err != nil {
		t.Fatal(err)
	}
	at := slices.IndexFunc(examples.All, func(e example.Example) bool { return e.Name == "night-shift" })
	all, err := examples.All[at].Everything(public)
	if err != nil {
		t.Fatal(err)
	}
	demo := all.Racks[planning.RackID]
	code, standIns := encode(t, demo, public, true)
	got, _ := decode(t, code, public)
	if len(standIns) != 0 || len(code) > 8000 || len(got.Patch.Connections) != len(demo.Patch.Connections) {
		t.Fatalf("%d characters, %d stand-ins", len(code), len(standIns))
	}
	t.Logf("%d modules, %d cables: %d characters", len(demo.Instances), len(demo.Patch.Connections), len(code))
}

func TestALinkToASkiffNeedsANewerReader(t *testing.T) {
	sent := rack()
	sent.Case.Body = project.BodySkiff
	sent.Case.Banks = []project.Bank{{ID: "bank-deck", Label: "Deck", TiltDeg: 90, WallDepthMM: 50}}
	for i := range sent.Case.Rows {
		sent.Case.Rows[i].BankID = "bank-deck"
	}
	if code, _ := encode(t, sent, nil, false); !strings.HasPrefix(code, "2.") {
		t.Fatal(code[:2])
	}
}

func TestOnlyALinkWith1URowsNeedsANewerReader(t *testing.T) {
	sent := rack()
	if code, _ := encode(t, sent, nil, false); !strings.HasPrefix(code, "1.") {
		t.Fatal(code[:2])
	}
	sent.Case.Rows = append(sent.Case.Rows, project.Row{ID: "one", BankID: "bank", Label: "1U", CapacityHP: 84, PitchMM: project.ShallowPitchMM, Format: project.FormatIntellijel})
	code, _ := encode(t, sent, nil, false)
	got, _ := decode(t, code, nil)
	if !strings.HasPrefix(code, "2.") || got.Case.Rows[1].Format != project.FormatIntellijel {
		t.Fatalf("%s %+v", code[:2], got.Case.Rows)
	}
}

func TestADeskGoesIntoALinkAndComesBackWired(t *testing.T) {
	first, second := rack(), rack()
	second.Name = "second"
	source, target := first.Patch.Connections[0].From, first.Patch.Connections[0].To
	d := desk.Desk{Format: desk.FormatPlain, ID: "on-rack", Things: []desk.Thing{
		{ID: "thing-a", Rack: "version-a"},
		{ID: "thing-b", Rack: "version-b", Place: desk.Place{X: 30, Turn: 2}},
		{ID: "thing-c", Gear: "maker/box", Place: desk.Place{X: -20}},
	}, Cables: []desk.DeskCable{
		{ID: "across", From: desk.DeskEnd{Thing: "thing-a", Instance: source.InstanceID, Port: source.PortID}, To: desk.DeskEnd{Thing: "thing-b", Instance: target.InstanceID, Port: target.PortID}, Annotation: "private"},
		{ID: "out", From: desk.DeskEnd{Thing: "thing-c", Port: "mainLeft"}, To: desk.DeskEnd{Thing: desk.Speakers, Port: desk.SpeakerPorts[0]}},
	}}
	code, _, err := sharelink.EncodeDesk(d, map[string]project.Project{"version-a": first, "version-b": second}, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	got, _, err := sharelink.DecodeDesk(code, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(code, "3.") || !sharelink.IsDesk(code) || len(got.Racks) != 2 || got.Racks[got.Desk.Things[1].Rack].Name != "second" || got.Desk.Things[2].Gear != "maker/box" || got.Desk.Things[1].Place.Turn != 2 {
		t.Fatalf("%.40s %+v", code, got.Desk)
	}
	across := got.Desk.Cables[0]
	there := got.Racks[got.Desk.Things[1].Rack]
	if across.Annotation != "" || !slices.ContainsFunc(there.Instances, func(i project.Instance) bool { return i.ID == across.To.Instance }) || len(got.Desk.Cables) != 2 {
		t.Fatalf("%+v", got.Desk.Cables)
	}
	// Both racks have the same modules, which the link lists once.
	listed := sharelink.Modules(code)
	if len(listed) != len(slices.Compact(slices.Sorted(slices.Values(listed)))) {
		t.Fatalf("modules listed twice: %v", listed)
	}
	// A rack's own link is read as before, and no desk's link as a rack's.
	if _, _, err := sharelink.Decode(code, nil); err == nil {
		t.Fatal("a desk was read as one rack")
	}
}

func TestTheNameOfADeskGoesWithItsLinkAndAsksForANewerReader(t *testing.T) {
	d := desk.Desk{Format: desk.FormatPlain, ID: "on-rack", Things: []desk.Thing{{ID: "thing-a", Rack: "version-a"}}, Cables: []desk.DeskCable{}}
	racks := map[string]project.Project{"version-a": rack()}
	for name, format := range map[string]string{"": "3.", "Studio": "6."} {
		sent := d
		if name != "" {
			sent.Format, sent.Name = desk.Format, name
		}
		for _, notes := range []bool{false, true} {
			code, _, err := sharelink.EncodeDesk(sent, racks, nil, notes)
			if err != nil {
				t.Fatal(err)
			}
			got, _, err := sharelink.DecodeDesk(code, nil)
			if err != nil || !strings.HasPrefix(code, format) || !sharelink.IsDesk(code) || got.Desk.Name != name {
				t.Errorf("%q with notes %v: %.10s %+v, %v", name, notes, code, got.Desk, err)
			}
		}
	}
}

func TestADeskWithoutARackGoesIntoALinkAndComesBack(t *testing.T) {
	d := desk.Desk{Format: desk.FormatPlain, ID: "d", Things: []desk.Thing{{ID: "thing-a", Gear: "maker/box"}, {ID: "thing-b", Gear: "maker/box", Place: desk.Place{X: 30}}}, Cables: []desk.DeskCable{
		{ID: "across", From: desk.DeskEnd{Thing: "thing-a", Port: "out"}, To: desk.DeskEnd{Thing: "thing-b", Port: "in"}},
	}}
	code, _, err := sharelink.EncodeDesk(d, nil, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	got, _, err := sharelink.DecodeDesk(code, nil)
	// The number is that of desks with a name, which a version from before calls newer rather than broken.
	if err != nil || !strings.HasPrefix(code, "6.") || !sharelink.IsDesk(code) || len(got.Racks) != 0 ||
		len(got.Desk.Things) != 2 || got.Desk.Things[1].Place.X != 30 || len(got.Desk.Cables) != 1 || got.Desk.Cables[0].To.Port != "in" {
		t.Fatalf("%.10s %+v, %v", code, got.Desk, err)
	}
}

func TestAnEmptyDeskIsNotPutIntoALink(t *testing.T) {
	d := desk.Desk{Format: desk.Format, ID: "d", Name: "Studio", Things: []desk.Thing{}, Cables: []desk.DeskCable{}}
	if _, _, err := sharelink.EncodeDesk(d, nil, nil, false); !errors.Is(err, desk.ErrEmpty) {
		t.Error(err)
	}
}

// Links that are out in the world must go on being written as they were, byte for byte.
func TestTheLinkOfADeskWithARackIsWrittenAsBefore(t *testing.T) {
	const recorded = "3.hJNPc9MwEMW_CvO4bovTP0PZG9ADnaHlQDl1clBsORHWH48sN00z-u6M1m4aGBhOtnbf7k_rt96jAe_RhuhUAi8IpgHDGt_pBoS0MX49gB_2UyItQIiq7sCI5b23qtalxRO4IjyDq5zpRX0GwlqrCIZTnY7vVuHpj6KTs0PZklCrldVHvLow2hhcUctlXtr2ISZpa_xX3SZkQgrHqqHXBTm8aq3o8jITnCCaw73CUIOwBV8RFBi3JQpCAGPK_TxUhDGBYMH49uMeVIa4JOzAHypCBGP0nQ9bj0I6hjjj9T8pc_IVY_xMubn7D2QpkX0xhPfwYNyZ9Sa9-b4xbYIM60drCUaaO3HqEYyVLU4SeqmWcLExE7oSWSvjwe9PLzNB7HKh0WC0DuKxk4UZwMVQ72VhRnCKo5abTy-_Nz-rXkqrqTS07YkslNhftKvQ7MCwqtMgeOUK8z6qR21BWCnfHS1IOYJg1UpbMD5Nx2RsutbrgiM83U603fx8np9bZe217tNGzvIVw_Z410M_827-QrqXbK16VZu0-9KDry4IvUm19Fucn5-eX1IZb9DpQJDNd9qnwlkShjDGWt-FpOfAWgenU9x9Dr41jfblP8HonVbDGOULW-NMGmY7RqsPI1xUeXLuYQ9V8kbG7OeVzYTVHF1MUeNLsAbjbdtWVVWJB0kaWDA-jo0JmBVVVTSYANUyL3POvwYA"
	d := desk.Desk{Format: desk.FormatPlain, ID: "on-rack", Things: []desk.Thing{{ID: "thing-a", Rack: "version-a"}, {ID: "thing-b", Gear: "maker/box", Place: desk.Place{X: -20}}}, Cables: []desk.DeskCable{
		{ID: "out", From: desk.DeskEnd{Thing: "thing-b", Port: "mainLeft"}, To: desk.DeskEnd{Thing: desk.Speakers, Port: desk.SpeakerPorts[0]}},
	}}
	code, _, err := sharelink.EncodeDesk(d, map[string]project.Project{"version-a": rack()}, nil, false)
	if err != nil || code != recorded {
		t.Errorf("%s, %v", code, err)
	}
}

func TestTheTagsOfADeskGoIntoItsLinkAndAskForANewerReader(t *testing.T) {
	d := desk.Desk{Format: 3, ID: "on-rack", Things: []desk.Thing{
		{ID: "thing-a", Rack: "version-a"}, {ID: "thing-b", Gear: "maker/box", Place: desk.Place{X: -20}},
	}, Cables: []desk.DeskCable{
		{ID: "left", From: desk.DeskEnd{Thing: "thing-b", Port: "mainLeft"}, To: desk.DeskEnd{Thing: desk.Speakers, Port: "left"}, Tags: []string{"path-mix", "path-low"}},
		{ID: "right", From: desk.DeskEnd{Thing: "thing-b", Port: "mainRight"}, To: desk.DeskEnd{Thing: desk.Speakers, Port: "right"}, Tags: []string{"path-mix"}},
	}, Tags: []desk.DeskTag{{ID: "path-mix", Label: "Mix", Color: "#e7bb68", Annotation: "private"}, {ID: "path-low", Label: "Low end", Color: "#83bbff"}}}
	for notes, note := range map[bool]string{false: "", true: "private"} {
		code, _, err := sharelink.EncodeDesk(d, map[string]project.Project{"version-a": rack()}, nil, notes)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(code, "4.") || !sharelink.IsDesk(code) {
			t.Errorf("an older Stellwerk would call it broken instead of newer: %.10s", code)
		}
		got, _, err := sharelink.DecodeDesk(code, nil)
		if err != nil {
			t.Fatal(err)
		}
		worn := func(cable desk.DeskCable) (labels []string) {
			for _, id := range cable.Tags {
				at := slices.IndexFunc(got.Desk.Tags, func(tag desk.DeskTag) bool { return tag.ID == id })
				labels = append(labels, got.Desk.Tags[at].Label)
			}
			return labels
		}
		if !slices.Equal(worn(got.Desk.Cables[0]), []string{"Mix", "Low end"}) || !slices.Equal(worn(got.Desk.Cables[1]), []string{"Mix"}) ||
			got.Desk.Tags[0].Color != "#e7bb68" || got.Desk.Tags[0].Annotation != note {
			t.Errorf("with notes %v: %+v", notes, got.Desk)
		}
		if _, _, err := sharelink.Decode(code, nil); err == nil {
			t.Error("a desk was read as one rack")
		}
	}
	if d.Cables[0].Tags[0] != "path-mix" {
		t.Error("the desk itself was changed")
	}
}

func TestADeskWithTheCableHolderMovedAsksForANewerReaderInItsLink(t *testing.T) {
	d := desk.Desk{Format: 4, ID: "on-rack", Things: []desk.Thing{{ID: "thing-a", Rack: "version-a"}},
		Cables: []desk.DeskCable{}, Holder: &desk.Holder{Right: true}}
	code, _, err := sharelink.EncodeDesk(d, map[string]project.Project{"version-a": rack()}, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(code, "5.") || !sharelink.IsDesk(code) {
		t.Errorf("an older Stellwerk would call it broken instead of newer: %.10s", code)
	}
	got, _, err := sharelink.DecodeDesk(code, nil)
	if err != nil || !reflect.DeepEqual(got.Desk.Holder, d.Holder) {
		t.Errorf("%+v, %v", got.Desk.Holder, err)
	}
}
