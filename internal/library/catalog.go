package library

import (
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

// Catalog is the public library as the app reads it: a list to search, and the modules asked for by name.
type Catalog interface {
	// Index lists every module.
	Index() ([]Entry, error)
	// Modules gives those of these ids that there are, in full.
	Modules(ids []string) (Library, error)
}

// Entry is as much of a module as a list and a search need.
type Entry struct {
	ID            string         `json:"id"`
	Manufacturer  string         `json:"manufacturer"`
	Model         string         `json:"model"`
	Variant       string         `json:"variant,omitempty"`
	HP            float64        `json:"hp"`
	PanelHeightMM float64        `json:"panelHeightMm"`
	DepthMM       float64        `json:"depthMm,omitempty"`
	Power         *project.Rails `json:"power,omitempty"`
	Description   string         `json:"description,omitempty"`
	// Jacks are the labels of its jacks.
	Jacks string `json:"jacks,omitempty"`
	// Does is what the module does, the main kind first; Aliases are other names it is known by.
	Does    []project.ModuleKind `json:"does,omitempty"`
	Aliases []string             `json:"aliases,omitempty"`
	// Faces are its faceplates, where there is more than one to choose from.
	Faces          []Face `json:"faces,omitempty"`
	DefaultVariant string `json:"defaultVariant,omitempty"`
}

// Face is the name of a faceplate.
type Face struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Finish string `json:"finish,omitempty"`
}

// EntryOf is how a module is listed.
func EntryOf(d project.Definition) Entry {
	labels := make([]string, len(d.Ports))
	for i, p := range d.Ports {
		labels[i] = p.Label
	}
	e := Entry{
		ID: d.ID, Manufacturer: d.Manufacturer, Model: d.Model, Variant: d.Variant, HP: d.HP, PanelHeightMM: d.PanelHeightMM,
		DepthMM: d.DepthMM, Power: d.Power, Description: d.Description, Jacks: strings.Join(labels, " "), DefaultVariant: d.DefaultVariant,
		Does: d.Does, Aliases: d.Aliases,
	}
	for _, v := range d.Variants {
		e.Faces = append(e.Faces, Face{ID: v.ID, Name: v.Name, Finish: v.Finish})
	}
	return e
}

// Outline is the module as far as its entry knows it: enough to recognise it.
func (e Entry) Outline() project.Definition {
	d := project.Definition{ID: e.ID, Manufacturer: e.Manufacturer, Model: e.Model, HP: e.HP, PanelHeightMM: e.PanelHeightMM, Aliases: e.Aliases, DefaultVariant: e.DefaultVariant}
	for _, f := range e.Faces {
		d.Variants = append(d.Variants, project.Variant{ID: f.ID, Name: f.Name, Finish: f.Finish})
	}
	return d
}

// Index lists the modules of the library.
func (l Library) Index() ([]Entry, error) {
	entries := make([]Entry, len(l))
	for i, d := range l {
		entries[i] = EntryOf(d)
	}
	return entries, nil
}

// Modules gives those of these ids that the library has, in its order.
func (l Library) Modules(ids []string) (Library, error) {
	wanted := make(map[string]bool, len(ids))
	for _, id := range ids {
		wanted[id] = true
	}
	found := Library{}
	for _, d := range l {
		if wanted[d.ID] {
			found = append(found, d)
		}
	}
	return found, nil
}

// Used are the ids of the modules that stand, lie or are planned in a project, each once.
func Used(instances []project.Instance) []string {
	seen := map[string]bool{}
	ids := []string{}
	for _, x := range instances {
		if !seen[x.DefinitionID] {
			seen[x.DefinitionID] = true
			ids = append(ids, x.DefinitionID)
		}
	}
	return ids
}

// Sorted gives modules in the order a project holds them, so that the same project always reads the same.
func Sorted(modules []project.Definition) []project.Definition {
	sorted := append([]project.Definition{}, modules...)
	slices.SortStableFunc(sorted, func(a, b project.Definition) int { return strings.Compare(a.ID, b.ID) })
	return sorted
}

// Carried is the project with the modules it has to hold itself: those it uses, and those the catalog does not have in
// exactly this form. The others are looked up there when they are wanted.
func Carried(p project.Project, catalog Catalog) (project.Project, error) {
	used := map[string]bool{}
	for _, id := range Used(p.Instances) {
		used[id] = true
	}
	unused := []string{}
	for _, d := range p.Definitions {
		if !used[d.ID] {
			unused = append(unused, d.ID)
		}
	}
	known, err := catalog.Modules(unused)
	if err != nil {
		return p, err
	}
	at := index(known)
	kept := make([]project.Definition, 0, len(p.Definitions))
	for _, d := range p.Definitions {
		if i, listed := at[d.ID]; used[d.ID] || !listed || !unchanged(known[i], d) && !shippedEarlier(d) {
			kept = append(kept, d)
		}
	}
	p.Definitions = Sorted(kept)
	return p, nil
}
