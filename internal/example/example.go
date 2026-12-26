// Package example is what Stellwerk ships to look at and to begin with: racks, and maybe the desk they stand on.
package example

import (
	"cmp"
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
	// Names are what its racks are called, for those that are not called as their project is.
	Names map[string]string `json:"names,omitempty"`
	// Racks by the names a desk has for them; the current one, planning.RackID, is always there.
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

// RackName is what a rack of the example is called.
func (e Example) RackName(id string) string { return cmp.Or(e.Names[id], e.Racks[id].Name) }

// List is the list of its racks. For one rack without a name of its own it is the list of someone who has none.
func (e Example) List() planning.PlanningWorkspace {
	list := planning.NewWorkspace()
	if name := e.Names[planning.RackID]; name != "" {
		list.Versions[0].Name = name
	}
	for _, id := range slices.Sorted(maps.Keys(e.Racks)) {
		if id != planning.RackID {
			list.Versions = append(list.Versions, planning.RackVersion{ID: id, Name: e.RackName(id)})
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
