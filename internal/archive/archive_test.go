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

func TestADeskThatSaysWhereTheStudioStandsNeedsItsOwnFormat(t *testing.T) {
	d := desk.Desk{Format: desk.FormatStudio, ID: "on-rack", Things: []desk.Thing{{ID: "rack", Rack: "rack"}}, Cables: []desk.DeskCable{},
		Studio: []desk.StudioThing{{Kind: desk.Lamp, Off: true}}}
	data, _, err := Write(Archive{Kind: KindDesk, Table: &Table{Desk: d, Racks: map[string]Rack{"rack": {Name: "rack", Project: project.Blank()}}}}, time.Time{})
	if err != nil {
		t.Fatal(err)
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
	if err := json.NewDecoder(file).Decode(&said); err != nil || said.Format != 5 {
		t.Fatalf("format %d, %v", said.Format, err)
	}
	read, err := Read(data)
	if err != nil || read.Table == nil || !reflect.DeepEqual(read.Table.Desk.Studio, d.Studio) {
		t.Fatalf("%+v, %v", read.Table, err)
	}
}
