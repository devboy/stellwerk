// Package example is what Stellwerk ships to look at and to begin with: racks, and maybe the desk they stand on.
package example

import (
	"fmt"
	"maps"
	"slices"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// Example is one setup. Its modules are those of the library.
type Example struct {
	Name        string `json:"name"`
	Title       string `json:"title"`
	Description string `json:"description"`
	// Racks by the ids a desk has for them, each with its own name; the current one, planning.RackID, is always there.
	Racks map[string]library.Rack `json:"racks,omitempty"`
	Desk  *desk.Desk              `json:"desk,omitempty"`
}

// Beginning says what somebody who has no rack of their own finds in its place.
type Beginning struct {
	New Example `json:"new"`
	// Earlier is what everybody found before an example was kept with the first change. It must never become another one:
	// their own desks and patches may refer to its modules.
	Earlier Example `json:"earlier"`
}

// Shipped are the examples in the order they are listed, and those people begin with.
type Shipped struct {
	All   []Example
	Begin Beginning
}

// For chooses by whether anything is kept already.
func (b Beginning) For(kept bool) Example {
	if kept {
		return b.Earlier
	}
	return b.New
}

// AsOnceFound is what people had of an example before a desk came with it: the rack alone, under the name that the list of
// somebody new has for it.
func (e Example) AsOnceFound() Example {
	rack := e.Racks[planning.RackID]
	rack.Name = planning.NewWorkspace().Versions[0].Name
	e.Racks, e.Desk = map[string]library.Rack{planning.RackID: rack}, nil
	return e
}

// List is the list of its racks, in which each is called as it says itself.
func (e Example) List() planning.PlanningWorkspace {
	list := planning.NewWorkspace()
	list.Versions[0].Name = e.Racks[planning.RackID].Name
	for _, id := range slices.Sorted(maps.Keys(e.Racks)) {
		if id != planning.RackID {
			list.Versions = append(list.Versions, planning.RackVersion{ID: id, Name: e.Racks[id].Name})
		}
	}
	return list
}

// Everything is the example as a user would have it.
func (e Example) Everything(modules library.Catalog) (planning.Everything, error) {
	all := planning.Everything{Workspace: e.List(), Racks: map[string]project.Project{}}
	for id, rack := range e.Racks {
		ids := make([]string, len(rack.Modules))
		for i, module := range rack.Modules {
			ids[i] = module.ID
		}
		used, err := modules.Modules(ids)
		if err != nil {
			return all, err
		}
		p, err := library.Follow(library.Join(rack, used), modules)
		if err != nil {
			return all, fmt.Errorf("the example %s: %w", e.Name, err)
		}
		all.Racks[id] = p
	}
	if e.Desk != nil {
		all.Desks = []desk.Desk{*e.Desk}
	}
	return all, nil
}
