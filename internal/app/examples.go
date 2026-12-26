package app

import (
	"context"
	"slices"
	"time"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

func (a App) LoadExamples(context.Context, contract.None) (contract.ExampleList, error) {
	if a.ports.Examples == nil {
		return contract.ExampleList{}, unsupported(noExamples)
	}
	list := contract.ExampleList{Examples: []contract.Example{}}
	for _, e := range a.ports.Examples.All {
		shown := contract.Example{Name: e.Name, Title: e.Title, Description: e.Description, Racks: len(e.Racks), IsDefault: e.Name == a.ports.Examples.Begin.New.Name}
		for _, rack := range e.Racks {
			shown.Modules += len(rack.Instances)
		}
		if e.Desk != nil {
			for _, thing := range e.Desk.Things {
				if thing.Gear != "" {
					shown.Devices++
				}
			}
		}
		list.Examples = append(list.Examples, shown)
	}
	return list, nil
}

// LoadExample gives the file of an example. It has no passport, so opening it always adds a copy, and does not say when
// it was saved, so it is the same file every time.
func (a App) LoadExample(_ context.Context, q contract.ExampleQuery) (contract.File, error) {
	if a.ports.Examples == nil || a.ports.Library == nil {
		return contract.File{}, unsupported(noExamples)
	}
	at := slices.IndexFunc(a.ports.Examples.All, func(e example.Example) bool { return e.Name == q.Name })
	if at < 0 {
		return contract.File{}, contract.Refuse(contract.Invalid, "There is no such example.")
	}
	e := a.ports.Examples.All[at]
	all, err := e.Everything(a.ports.Library)
	if err != nil {
		return contract.File{}, classify(err)
	}
	racks, projects := map[string]archive.Rack{}, []project.Project{}
	for id, p := range all.Racks {
		racks[id] = archive.Rack{Name: e.RackName(id), Project: p}
		projects = append(projects, p)
	}
	file := archive.Archive{Kind: archive.KindDesk}
	if e.Desk != nil {
		file.Table = &archive.Table{Desk: *e.Desk, Racks: racks}
	} else {
		rack := racks[planning.RackID]
		file.Kind, file.Rack = archive.KindRack, &rack
	}
	return a.packed(file, projects, e.Name, time.Time{})
}
