package library

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

// Whether a module that a rack holds is the library's or the rack's own is decided in this file and nowhere else. It is
// the library's while it is in a form the library has ever shipped, which earlier.go knows without reading any module;
// so also in a step of the history from before the library changed it, or with the library out of reach.
//
// A rack follows the library: a module of it is shown as the library has it now. What the rack has done with the module
// must not be lost that way. A jack a cable is in stays, even if the library no longer has it, and a setting the module
// can no longer take is written into the note of the module.

// bare is a module without what following the library has added to it.
func bare(d project.Definition) project.Definition {
	kept := func(p project.Port) bool { return p.Kept }
	if slices.ContainsFunc(d.Ports, kept) {
		d.Ports = slices.DeleteFunc(slices.Clone(d.Ports), kept)
	}
	return d
}

// theLibrarys reports whether a rack's module is the library's, unchanged: in a form it has shipped, or in the one it
// lists, which is nil if it has no such module or it was not read.
func theLibrarys(held project.Definition, listed *project.Definition) bool {
	plain := bare(held)
	return !held.StandIn && (shipped(plain) || listed != nil && same(bare(*listed), plain))
}

// Unavailable says why modules the library lists could not be read. What could be read comes with it.
type Unavailable struct{ Problem string }

func (u *Unavailable) Error() string { return u.Problem }

// readable gives what the catalog can of these modules; one that is missing for now is treated as one it has not got.
func readable(catalog Catalog, ids []string) (Library, error) {
	found, err := catalog.Modules(ids)
	var missing *Unavailable
	if errors.As(err, &missing) {
		return found, nil
	}
	return found, err
}

// Follow is a project as it stands with the library of now, for a rack as it is read and for a step of its history
// alike. Of the library's modules it holds those in use, as the library has them now, or as they were if it has them no
// longer; the others are looked up there when they are wanted. The rack's own stay as they are.
func Follow(p project.Project, catalog Catalog) (project.Project, error) {
	ids := make([]string, len(p.Definitions))
	for i, d := range p.Definitions {
		ids[i] = d.ID
	}
	found, err := readable(catalog, ids)
	if err != nil {
		return p, err
	}
	listed := index(found)
	used := map[string]bool{}
	for _, id := range Used(p.Instances) {
		used[id] = true
	}
	cabled := cabledJacks(p.Instances, p.Patch)
	kept := make([]project.Definition, 0, len(p.Definitions))
	followed := Library{}
	for _, d := range p.Definitions {
		var now *project.Definition
		if i, ok := listed[d.ID]; ok {
			now = &found[i]
		}
		switch {
		case now == nil || !theLibrarys(d, now):
			kept = append(kept, d)
		case used[d.ID]:
			next := keepCabled(*now, reference(d), cabled[d.ID])
			if !same(next, d) {
				followed = append(followed, next)
			}
			kept = append(kept, next)
		}
	}
	p.Definitions = Sorted(kept)
	p.Instances = noteUnfit(p.Instances, followed)
	return p, nil
}

// cabledJacks are the jacks of each module that have a cable.
func cabledJacks(instances []project.Instance, patch project.Patch) map[string]map[string]bool {
	of := map[string]string{}
	for _, x := range instances {
		of[x.ID] = x.DefinitionID
	}
	cabled := map[string]map[string]bool{}
	for _, c := range patch.Connections {
		for _, end := range []project.Endpoint{c.From, c.To} {
			if cabled[of[end.InstanceID]] == nil {
				cabled[of[end.InstanceID]] = map[string]bool{}
			}
			cabled[of[end.InstanceID]][end.PortID] = true
		}
	}
	return cabled
}

// keepCabled gives the module the jacks a cable of this rack needs, as the rack remembers them.
func keepCabled(d project.Definition, ref ModuleRef, cabled map[string]bool) project.Definition {
	for _, jack := range ref.Jacks {
		if !cabled[jack.ID] || d.TouchPoint(jack.ID) || slices.ContainsFunc(d.Ports, func(p project.Port) bool { return p.ID == jack.ID }) {
			continue
		}
		d.Ports = append(slices.Clip(d.Ports), project.Port{ID: jack.ID, Label: jack.Label, XMM: jack.XMM, YMM: jack.YMM, Direction: jack.Direction, Kept: true})
	}
	return d
}

// noteUnfit moves the settings that fit no control of their module any more into the module's note; if the note has no
// room for them, they are kept among what is noted of the module's menu.
func noteUnfit(instances []project.Instance, modules Library) []project.Instance {
	at := index(modules)
	var changed []project.Instance
	for i, x := range instances {
		m, known := at[x.DefinitionID]
		if !known || modules[m].StandIn {
			continue
		}
		unfit := []string{}
		for _, id := range slices.Sorted(maps.Keys(x.Values)) {
			if !slices.ContainsFunc(modules[m].Controls, func(c project.Control) bool {
				return c.ID == id && project.ValidateControlValue(c, x.Values[id]) == nil
			}) {
				unfit = append(unfit, id)
			}
		}
		if len(unfit) == 0 {
			continue
		}
		said := make([]string, len(unfit))
		values := maps.Clone(x.Values)
		for j, id := range unfit {
			said[j] = fmt.Sprintf("%s %v", id, values[id])
			delete(values, id)
		}
		note := "Set before the library changed this module: " + strings.Join(said, ", ")
		if x.Notes != "" {
			note = x.Notes + "\n" + note
		}
		if len(note) <= project.MaxNoteBytes {
			x.Notes = note
		} else {
			x.Settings = maps.Clone(x.Settings)
			if x.Settings == nil {
				x.Settings = map[string]any{}
			}
			for _, id := range unfit {
				x.Settings["was."+id[:min(len(id), 120)]] = x.Values[id]
			}
		}
		x.Values = values
		if changed == nil {
			changed = slices.Clone(instances)
		}
		changed[i] = x
	}
	if changed == nil {
		return instances
	}
	return changed
}
