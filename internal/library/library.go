// Package library separates the modules from the racks that use them.
//
// A library holds the modules. A rack names them by id and carries, for each one it uses, only what is needed to show
// a stand-in where the module is missing.
package library

import (
	"bytes"
	"encoding/json"
	"reflect"

	"github.com/devboy/stellwerk/internal/project"
)

// Library is a list of modules in the order they are shown.
type Library []project.Definition

// RackFormat is the version of the rack format.
const RackFormat = 1

// Rack is a project without its modules.
type Rack struct {
	Format    int                `json:"format" yaml:"format"`
	Name      string             `json:"name" yaml:"name"`
	Modules   []ModuleRef        `json:"modules" yaml:"modules"`
	Instances []project.Instance `json:"instances" yaml:"instances"`
	Case      project.Case       `json:"case" yaml:"case"`
	Patch     project.Patch      `json:"patch" yaml:"patch"`
}

// ModuleRef is a module as far as a rack has to know it without the library.
type ModuleRef struct {
	ID            string  `json:"id" yaml:"id"`
	Manufacturer  string  `json:"manufacturer" yaml:"manufacturer"`
	Model         string  `json:"model" yaml:"model"`
	HP            float64 `json:"hp" yaml:"hp"`
	PanelHeightMM float64 `json:"panelHeightMm" yaml:"panelHeightMm"`
	Jacks         []Jack  `json:"jacks" yaml:"jacks"`
	// An imported stand-in also keeps what counts in space and power.
	DepthMM  float64        `json:"depthMm,omitempty" yaml:"depthMm,omitempty"`
	Passive  bool           `json:"passive,omitempty" yaml:"passive,omitempty"`
	Power    *project.Rails `json:"power,omitempty" yaml:"power,omitempty"`
	Imported bool           `json:"imported,omitempty" yaml:"imported,omitempty"`
}

// Jack keeps a cable plugged in where it was.
type Jack struct {
	ID        string                `json:"id" yaml:"id"`
	Label     string                `json:"label" yaml:"label"`
	XMM       float64               `json:"xMm" yaml:"xMm"`
	YMM       float64               `json:"yMm" yaml:"yMm"`
	Direction project.PortDirection `json:"direction" yaml:"direction"`
}

func reference(d project.Definition) ModuleRef {
	ref := ModuleRef{ID: d.ID, Manufacturer: d.Manufacturer, Model: d.Model, HP: d.HP, PanelHeightMM: d.PanelHeightMM, Jacks: []Jack{},
		DepthMM: d.DepthMM, Passive: d.Passive, Power: d.Power, Imported: d.Imported}
	for _, p := range d.Ports {
		ref.Jacks = append(ref.Jacks, Jack{ID: p.ID, Label: p.Label, XMM: p.XMM, YMM: p.YMM, Direction: p.Direction})
	}
	return ref
}

// StandIn is what is shown for a module that is not there: a blank panel of its width with its jacks.
func StandIn(ref ModuleRef) project.Definition {
	d := project.Definition{
		ID: ref.ID, Manufacturer: ref.Manufacturer, Model: ref.Model, HP: ref.HP, PanelHeightMM: ref.PanelHeightMM,
		Description: "This module is not in the library. Its cables and settings are kept until it is.",
		Ports:       []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{}, StandIn: true,
		DepthMM: ref.DepthMM, Passive: ref.Passive, Power: ref.Power, Imported: ref.Imported,
	}
	if ref.Imported {
		d.Description = "A plain panel from your ModularGrid file, as the module is not in the library yet."
	}
	for _, j := range ref.Jacks {
		d.Ports = append(d.Ports, project.Port{ID: j.ID, Label: j.Label, XMM: j.XMM, YMM: j.YMM, Direction: j.Direction})
	}
	return d
}

func same(a, b project.Definition) bool {
	// Most are untouched, and comparing them in memory spares encoding the whole library on every save.
	if reflect.DeepEqual(a, b) {
		return true
	}
	left, leftErr := json.Marshal(a)
	right, rightErr := json.Marshal(b)
	return leftErr == nil && rightErr == nil && bytes.Equal(left, right)
}

func index(l Library) map[string]int {
	at := make(map[string]int, len(l))
	for i, d := range l {
		at[d.ID] = i
	}
	return at
}

// Split takes the modules out of a project. own are those that base does not have in exactly this form; with an empty
// base that is all of them, so nothing is lost.
func Split(p project.Project, base Library) (rack Rack, own Library) {
	rack = Rack{Format: RackFormat, Name: p.Name, Modules: []ModuleRef{}, Instances: p.Instances, Case: p.Case, Patch: p.Patch}
	used := map[string]bool{}
	for _, instance := range p.Instances {
		used[instance.DefinitionID] = true
	}
	at := index(base)
	own = Library{}
	for _, d := range p.Definitions {
		if used[d.ID] {
			rack.Modules = append(rack.Modules, reference(d))
		}
		if i, known := at[d.ID]; !d.StandIn && (!known || !unchanged(base[i], d) && (used[d.ID] || !shippedEarlier(d))) {
			own = append(own, d)
		}
	}
	return rack, own
}

// Join puts a project together again. A later library replaces a module of an earlier one, in its place. A module the
// rack uses and no library has stands in. The rack follows what the libraries say about the modules since it was kept.
func Join(rack Rack, libraries ...Library) project.Project {
	modules := Library{}
	at := map[string]int{}
	for _, l := range libraries {
		for _, d := range l {
			if i, known := at[d.ID]; known {
				modules[i] = d
				continue
			}
			at[d.ID] = len(modules)
			modules = append(modules, d)
		}
	}
	of := map[string]string{}
	for _, x := range rack.Instances {
		of[x.ID] = x.DefinitionID
	}
	cabled := map[string]map[string]bool{}
	for _, c := range rack.Patch.Connections {
		for _, end := range []project.Endpoint{c.From, c.To} {
			if cabled[of[end.InstanceID]] == nil {
				cabled[of[end.InstanceID]] = map[string]bool{}
			}
			cabled[of[end.InstanceID]][end.PortID] = true
		}
	}
	for _, ref := range rack.Modules {
		if i, known := at[ref.ID]; known {
			modules[i] = keepCabled(modules[i], ref, cabled[ref.ID])
			continue
		}
		at[ref.ID] = len(modules)
		modules = append(modules, StandIn(ref))
	}
	return project.Project{Version: 1, Name: rack.Name, Definitions: modules, Instances: noteUnfit(rack.Instances, modules), Case: rack.Case, Patch: rack.Patch}
}

// Merge makes one library of several. The first form of a module wins; differing names those that exist in two forms,
// so that they are never dropped unnoticed.
func Merge(libraries ...Library) (merged Library, differing []string) {
	at := map[string]int{}
	reported := map[string]bool{}
	merged = Library{}
	for _, l := range libraries {
		for _, d := range l {
			i, known := at[d.ID]
			if !known {
				at[d.ID] = len(merged)
				merged = append(merged, d)
			} else if !reported[d.ID] && !same(merged[i], d) {
				reported[d.ID] = true
				differing = append(differing, d.ID)
			}
		}
	}
	return merged, differing
}
