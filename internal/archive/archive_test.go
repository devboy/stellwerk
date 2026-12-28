package archive

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
	"github.com/devboy/stellwerk/internal/sharelink"
)

// An older Stellwerk reads format 1 and calls anything newer than that newer, not broken.
func TestOnlyAFileWithWhatOldVersionsCannotReadNeedsANewerReader(t *testing.T) {
	for name, c := range map[string]struct {
		change func(*project.Case)
		format int
	}{
		"3U":      {func(*project.Case) {}, 1},
		"1U rows": {func(c *project.Case) { c.Rows = []project.Row{{Format: project.FormatPulpLogic}} }, 2},
		"skiff":   {func(c *project.Case) { c.Body = project.BodySkiff }, 2},
	} {
		rack := project.Blank()
		c.change(&rack.Case)
		data, ending, err := Write(Archive{Kind: KindEverything, Everything: planning.Everything{Racks: map[string]project.Project{"a": rack}}}, time.Time{})
		if err != nil {
			t.Fatal(err)
		}
		if want := map[int]string{1: ".zip", 2: ".stellwerk"}[c.format]; ending != want {
			t.Errorf("%s: named %s", name, ending)
		}
		zipped, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			t.Fatal(err)
		}
		file, err := zipped.Open(Manifest)
		if err != nil {
			t.Fatal(err)
		}
		var said struct {
			Format int `json:"format"`
		}
		if err := json.NewDecoder(file).Decode(&said); err != nil || said.Format != c.format {
			t.Errorf("%s: format %d, %v", name, said.Format, err)
		}
	}
}

func TestADeskNeedsTheReaderThatKnowsAllOfIt(t *testing.T) {
	plain := desk.Desk{Format: 1, ID: "on-rack", Things: []desk.Thing{{ID: "rack", Rack: "rack"}, {ID: "ot", Gear: "maker/box"}},
		Cables: []desk.DeskCable{{ID: "c", From: desk.DeskEnd{Thing: "ot", Port: "out"}, To: desk.DeskEnd{Thing: desk.Speakers, Port: "left"}}}}
	furnished := plain
	furnished.Format, furnished.Studio = 2, []desk.StudioThing{{Kind: desk.Lamp, Off: true}}
	tagged := furnished
	tagged.Format, tagged.Tags = 3, []desk.DeskTag{{ID: "mix", Label: "Mix", Color: "#e7bb68"}}
	tagged.Cables = []desk.DeskCable{plain.Cables[0]}
	tagged.Cables[0].Tags = []string{"mix"}
	held := tagged
	held.Format, held.Holder = 4, &desk.Holder{Right: true}
	for says, c := range map[string]struct {
		desk   desk.Desk
		format int
	}{"as ever": {plain, 3}, "the lamp is off": {furnished, 5}, "a cable has a tag": {tagged, 6}, "the holder hangs right": {held, 7}} {
		data, _, err := Write(Archive{Kind: KindDesk, Table: &Table{Desk: c.desk, Racks: map[string]Rack{"rack": {Name: "rack", Project: project.Blank()}}}}, time.Time{})
		if err != nil {
			t.Fatal(err)
		}
		if got := formatIn(t, data); got != c.format {
			t.Errorf("%s: format %d", says, got)
		}
		read, err := Read(data)
		if err != nil || read.Table == nil || !reflect.DeepEqual(read.Table.Desk, c.desk) {
			t.Errorf("%s: %+v, %v", says, read.Table, err)
		}
	}
}

func TestTheNameOfADeskIsKeptInBothFilesAndAsksForTheNewestReader(t *testing.T) {
	plain := desk.Desk{Format: 1, ID: "on-rack", Things: []desk.Thing{{ID: "rack", Rack: "rack"}}, Cables: []desk.DeskCable{}}
	named := plain
	named.Format, named.Name = desk.Format, "Studio"
	for format, d := range map[int]desk.Desk{3: plain, 8: named} {
		for kind, a := range map[Kind]Archive{
			KindDesk:       {Kind: KindDesk, Table: &Table{Desk: d, Racks: map[string]Rack{"rack": {Name: "rack", Project: project.Blank()}}}},
			KindEverything: {Kind: KindEverything, Everything: planning.Everything{Desks: []desk.Desk{d}}},
		} {
			data, _, err := Write(a, time.Time{})
			if err != nil {
				t.Fatal(err)
			}
			if got := formatIn(t, data); got != format {
				t.Errorf("%s %q: format %d", kind, d.Name, got)
			}
			read, err := Read(data)
			if err != nil {
				t.Fatal(err)
			}
			got := read.Desks
			if kind == KindDesk {
				got = []desk.Desk{read.Table.Desk}
			}
			if !reflect.DeepEqual(got, []desk.Desk{d}) {
				t.Errorf("%s: %+v", kind, got)
			}
		}
	}
}

func TestADeskWithEveryNewerThingSaysTheNewestNumberEverywhere(t *testing.T) {
	// The ids are those a link gives, so that the desk comes out of one as it went in.
	all, _, err := desk.Desk{Format: 1, ID: "linked", Things: []desk.Thing{{ID: "t1", Rack: "r1"}, {ID: "t2", Gear: "maker/box"}},
		Cables: []desk.DeskCable{{ID: "c1", From: desk.DeskEnd{Thing: "t2", Port: "out"}, To: desk.DeskEnd{Thing: desk.Speakers, Port: "left"}}}}.Apply([]desk.DeskOp{
		{Tag: &desk.PutTag{Tag: project.Path{ID: "g1", Label: "Mix", Color: "#e7bb68", ConnectionIDs: []string{"c1"}}}},
		{Holder: &desk.Holder{Stand: &desk.Place{X: 20, Z: 4}}},
		{Rename: &desk.RenameDesk{Name: "Studio"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	unnamed, _, err := all.Apply([]desk.DeskOp{{Rename: &desk.RenameDesk{}}})
	if err != nil {
		t.Fatal(err)
	}
	unheld, _, err := unnamed.Apply([]desk.DeskOp{{Holder: &desk.Holder{}}})
	if err != nil {
		t.Fatal(err)
	}
	for says, c := range map[string]struct {
		desk             desk.Desk
		kept, link, file int
	}{
		"all of it":            {all, desk.Format, sharelink.Format, Format},
		"without the name":     {unnamed, 4, 5, formatHolder},
		"with the holder back": {unheld, 3, 4, formatTags},
	} {
		if c.desk.Format != c.kept {
			t.Errorf("%s: desk format %d", says, c.desk.Format)
		}
		data, err := json.Marshal(desk.Kept{Desk: c.desk})
		if err != nil {
			t.Fatal(err)
		}
		if kept, err := desk.DecodeKept(data); err != nil || !reflect.DeepEqual(kept.Desk, c.desk) {
			t.Errorf("%s, kept: %+v, %v", says, kept.Desk, err)
		}
		code, _, err := sharelink.EncodeDesk(c.desk, map[string]project.Project{"r1": project.Blank()}, nil, true)
		if err != nil {
			t.Fatal(err)
		}
		linked, _, err := sharelink.DecodeDesk(code, nil)
		if err != nil || !strings.HasPrefix(code, fmt.Sprintf("%d.", c.link)) || !sharelink.IsDesk(code) || !reflect.DeepEqual(linked.Desk, c.desk) {
			t.Errorf("%s, link: %.10s %+v, %v", says, code, linked.Desk, err)
		}
		for kind, a := range map[Kind]Archive{
			KindDesk:       {Kind: KindDesk, Table: &Table{Desk: c.desk, Racks: map[string]Rack{"r1": {Name: "rack", Project: project.Blank()}}}},
			KindEverything: {Kind: KindEverything, Everything: planning.Everything{Desks: []desk.Desk{c.desk}}},
		} {
			data, _, err := Write(a, time.Time{})
			if err != nil {
				t.Fatal(err)
			}
			if got := formatIn(t, data); got != c.file {
				t.Errorf("%s, %s: format %d", says, kind, got)
			}
			read, err := Read(data)
			if err != nil {
				t.Fatal(err)
			}
			got := read.Desks
			if kind == KindDesk {
				got = []desk.Desk{read.Table.Desk}
			}
			if !reflect.DeepEqual(got, []desk.Desk{c.desk}) {
				t.Errorf("%s, %s: %+v", says, kind, got)
			}
		}
	}
}

func TestADeskWithoutARackGoesIntoAFileOfItsOwnAndIntoOneWithEverything(t *testing.T) {
	alone := desk.Desk{Format: 1, ID: "boxes", Things: []desk.Thing{{ID: "ot", Gear: "maker/box"}}, Cables: []desk.DeskCable{}}
	data, ending, err := Write(Archive{Kind: KindDesk, Table: &Table{Desk: alone}}, time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	read, err := Read(data)
	// The number is that of desks with a name, which a version from before calls newer rather than broken.
	if err != nil || ending != ".stellwerk" || formatIn(t, data) != 8 || !reflect.DeepEqual(read.Table.Desk, alone) {
		t.Errorf("%s: %+v, %v", ending, read.Table, err)
	}
	empty := desk.Desk{Format: desk.Format, ID: "bare", Name: "Studio", Things: []desk.Thing{}, Cables: []desk.DeskCable{}}
	if _, _, err := Write(Archive{Kind: KindDesk, Table: &Table{Desk: empty}}, time.Time{}); !errors.Is(err, desk.ErrEmpty) {
		t.Errorf("an empty desk: %v", err)
	}
	data, _, err = Write(Archive{Kind: KindEverything, Everything: planning.Everything{Desks: []desk.Desk{alone, empty}}}, time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	read, err = Read(data)
	if err != nil || !reflect.DeepEqual(read.Desks, []desk.Desk{alone, empty}) {
		t.Errorf("%+v, %v", read.Desks, err)
	}
}

func TestATagOnACableOfASavedPatchAsksForTheNewestReader(t *testing.T) {
	kept := func(tags ...desk.DeskTag) Archive {
		return Archive{Kind: KindEverything, Everything: planning.Everything{Away: map[string]planning.KeptAway{"p": {Cables: []planning.AwayCable{{ID: "c", Tags: tags}}}}}}
	}
	for format, a := range map[int]Archive{4: kept(), 6: kept(desk.DeskTag{ID: "mix", Label: "Mix"})} {
		data, _, err := Write(a, time.Time{})
		if err != nil {
			t.Fatal(err)
		}
		if got := formatIn(t, data); got != format {
			t.Errorf("format %d instead of %d", got, format)
		}
	}
}

func formatIn(t *testing.T, data []byte) int {
	t.Helper()
	zipped, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	file, err := zipped.Open(Manifest)
	if err != nil {
		t.Fatal(err)
	}
	var said struct {
		Format int `json:"format"`
	}
	if err := json.NewDecoder(file).Decode(&said); err != nil {
		t.Fatal(err)
	}
	return said.Format
}
