package archive

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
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
