package planning

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"

	"github.com/devboy/stellwerk/internal/project"
)

// mountedModule is what cannot be changed on a module without a screwdriver. Cables, controls and notes are not in it.
type mountedModule struct {
	ID, DefinitionID  string
	Status            project.InstanceStatus
	RotationDeg       project.Rotation
	HP, PanelHeightMM float64
	Locked            bool
	// Left out for the default faceplate, so that a rack locked before there were panels is still built the same.
	Panel string `json:",omitempty"`
}

// buildOf identifies how a rack is built: its case, and which modules are where. The order in the file does not matter.
func buildOf(p project.Project) string {
	built := struct {
		Case    project.Case
		Modules []mountedModule
	}{Case: p.Case}
	built.Case.Placements = slices.SortedFunc(slices.Values(p.Case.Placements), func(a, b project.Placement) int { return cmp.Compare(a.InstanceID, b.InstanceID) })
	definitions := make(map[string]project.Definition, len(p.Definitions))
	for _, definition := range p.Definitions {
		definitions[definition.ID] = definition
	}
	for _, instance := range p.Instances {
		size := definitions[instance.DefinitionID]
		built.Modules = append(built.Modules, mountedModule{instance.ID, instance.DefinitionID, instance.Status, instance.RotationDeg, size.HP, size.PanelHeightMM, instance.Locked, otherPanel(size, instance.Variant)})
	}
	slices.SortFunc(built.Modules, func(a, b mountedModule) int { return cmp.Compare(a.ID, b.ID) })
	data, _ := json.Marshal(built)
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// otherPanel is the faceplate a module has, where that is not its default one.
func otherPanel(d project.Definition, variant string) string {
	if variant == d.DefaultVariant || !slices.ContainsFunc(d.Variants, func(v project.Variant) bool { return v.ID == variant }) {
		return ""
	}
	return variant
}
