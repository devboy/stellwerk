package library

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

// A rack follows the library: a module that its user has not changed is shown as the library has it now. What the rack
// has done with the module must not be lost that way. A jack a cable is in stays, even if the library no longer has it,
// and a setting the module can no longer take is written into the note of the module.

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

// unchanged reports whether a rack's module is the library's: as it is listed, or with jacks the rack has kept.
func unchanged(listed, held project.Definition) bool {
	kept := func(p project.Port) bool { return p.Kept }
	if slices.ContainsFunc(held.Ports, kept) {
		held.Ports = slices.DeleteFunc(slices.Clone(held.Ports), kept)
	}
	return same(listed, held) || shippedEarlier(held)
}

// noteUnfit moves the settings that fit no control of their module any more into the module's note.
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
		x.Values = maps.Clone(x.Values)
		for j, id := range unfit {
			said[j] = fmt.Sprintf("%s %v", id, x.Values[id])
			delete(x.Values, id)
		}
		note := "Set before the library changed this module: " + strings.Join(said, ", ")
		if x.Notes != "" {
			note = x.Notes + "\n" + note
		}
		// A note that is full already has no room for more.
		if len(note) <= project.MaxNoteBytes {
			x.Notes = note
		}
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
