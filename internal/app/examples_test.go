package app_test

import (
	"bytes"
	"context"
	"testing"

	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
	"github.com/devboy/stellwerk/internal/sharelink"
)

func TestAnExampleIsAFileLikeTheOnesPeopleSave(t *testing.T) {
	blank := project.Blank()
	blank.Name = "Named"
	rack, _ := library.Split(blank, nil)
	table := desk.Empty("d")
	table.Things = []desk.Thing{{ID: "a", Rack: planning.RackID}}
	racks := map[string]library.Rack{planning.RackID: rack}
	alone := example.Example{Name: "alone", Racks: racks}
	placed := example.Example{Name: "placed", Racks: racks, Desk: &table}
	api := app.New(app.Ports{Library: library.Library{}, Examples: &example.Shipped{All: []example.Example{alone, placed}, Begin: example.Beginning{New: placed}}})

	list, err := api.LoadExamples(context.Background(), contract.None{})
	if err != nil || len(list.Examples) != 2 || list.Examples[0].IsDefault || !list.Examples[1].IsDefault {
		t.Fatal(list, err)
	}
	read := func(name string) archive.Archive {
		t.Helper()
		file, err := api.LoadExample(context.Background(), contract.ExampleQuery{Name: name})
		if err != nil {
			t.Fatal(err)
		}
		if file.Name != name+".stellwerk" {
			t.Errorf("it is called %s", file.Name)
		}
		again, _ := api.LoadExample(context.Background(), contract.ExampleQuery{Name: name})
		if !bytes.Equal(file.Content, again.Content) {
			t.Error("it is another file the second time")
		}
		got, err := archive.Read(file.Content)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	if got := read("alone"); got.Kind != archive.KindRack || got.Rack.Name != "Named" || got.Rack.Passport.ID != "" || got.SavedAt != "" {
		t.Errorf("%+v", got)
	}
	if got := read("placed"); got.Kind != archive.KindDesk || got.Table.Racks[planning.RackID].Name != "Named" || got.Table.Racks[planning.RackID].Passport.ID != "" {
		t.Errorf("%+v", got)
	}
	if _, err := api.LoadExample(context.Background(), contract.ExampleQuery{Name: "none"}); err == nil {
		t.Error("an example that is not there was given")
	}
	for i, onDesk := range []bool{false, true} {
		if link := list.Examples[i].Link; link == "" || sharelink.IsDesk(link) != onDesk {
			t.Errorf("the link of %s is %q", list.Examples[i].Name, link)
		}
	}
}
