package planning

import (
	"slices"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/project"
)

// AwayCable is a cable of the desk as a saved patch of one rack keeps it.
type AwayCable struct {
	ID         string `json:"id"`
	Color      string `json:"color,omitempty"`
	Annotation string `json:"annotation,omitempty"`
	// Jack is the end in the rack of the patch.
	Jack project.Endpoint `json:"jack"`
	// Into means that the cable runs into that jack rather than out of it.
	Into bool   `json:"into,omitempty"`
	Far  FarEnd `json:"far"`
	// Tags are those it had on the desk, whole, as another desk may not have them.
	Tags []desk.DeskTag `json:"tags,omitempty"`
}

// FarEnd is a jack outside the rack. Name and Was say what it was once it is gone.
type FarEnd struct {
	Thing string `json:"thing"`
	// Gear is the device and Rack the rack that the thing was; the speakers are neither.
	Gear     string `json:"gear,omitempty"`
	Rack     string `json:"rack,omitempty"`
	Instance string `json:"instance,omitempty"`
	Port     string `json:"port"`
	Name     string `json:"name"`
	Was      string `json:"was,omitempty"`
}

// KeptAway are the desk cables of a saved patch as they are kept beside the list: an older Stellwerk reads the list
// strictly and would call all of it damaged if they stood in it. They belong to the patch as it was at UpdatedAt, so
// that they do not come back once somebody who does not know them has put other cables into it.
type KeptAway struct {
	UpdatedAt string      `json:"updatedAt"`
	Cables    []AwayCable `json:"cables"`
}

// split gives the list as it is stored and, by patch id, what is kept beside it.
func (w PlanningWorkspace) split() (PlanningWorkspace, map[string]KeptAway) {
	away := map[string]KeptAway{}
	w.Patches = slices.Clone(w.Patches)
	for i, patch := range w.Patches {
		if patch.Away != nil {
			away[patch.ID] = KeptAway{UpdatedAt: patch.UpdatedAt, Cables: patch.Away}
			w.Patches[i].Away = nil
		}
	}
	return w, away
}

// joined is the list with what is kept beside its patches, as far as that belongs to them as they are.
func (w PlanningWorkspace) joined(kept func(patch string) *KeptAway) PlanningWorkspace {
	w.Patches = slices.Clone(w.Patches)
	for i, patch := range w.Patches {
		if beside := kept(patch.ID); beside != nil && beside.UpdatedAt == patch.UpdatedAt {
			w.Patches[i].Away = beside.Cables
		}
	}
	return w
}
