package project

import (
	"maps"
	"slices"
)

// Earlier files keep a touch point among the ports, as a port of the type "contact". It is a part of the panel and no
// jack, so it is read as a control, and a cable that was drawn to one is left out.

// Upgrade brings a project from an earlier file up to date. It is called wherever one is read.
func Upgrade(p *Project) {
	for i := range p.Definitions {
		upgradeDefinition(&p.Definitions[i])
	}
	dropCablesToTouchPoints(p)
}

// UpgradeDefinitions does the same for modules that come without a rack.
func UpgradeDefinitions(definitions []Definition) {
	for i := range definitions {
		upgradeDefinition(&definitions[i])
	}
}

// TouchPoint reports whether the name is that of a touch point of the module, and not of a jack.
func (d Definition) TouchPoint(id string) bool {
	return slices.ContainsFunc(d.Controls, func(c Control) bool { return c.ID == id && c.Kind == KindTouchPoint }) &&
		!slices.ContainsFunc(d.Ports, func(p Port) bool { return p.ID == id })
}

func wasTouchPoint(p Port) bool { return p.PhysicalType == portContact }

func upgradeDefinition(d *Definition) {
	if !slices.ContainsFunc(d.Ports, wasTouchPoint) {
		return
	}
	ports, moved := []Port{}, []string{}
	controls := slices.Clone(d.Controls)
	for _, p := range d.Ports {
		if !wasTouchPoint(p) {
			ports = append(ports, p)
			continue
		}
		moved = append(moved, p.ID)
		controls = append(controls, Control{ID: p.ID, Label: p.Label, XMM: p.XMM, YMM: p.YMM, Kind: KindTouchPoint, DiameterMM: p.DiameterMM})
	}
	d.Ports, d.Controls = ports, controls
	d.Variants = slices.Clone(d.Variants)
	for i := range d.Variants {
		looks := maps.Clone(d.Variants[i].Ports)
		for _, id := range moved {
			delete(looks, id)
		}
		d.Variants[i].Ports = looks
	}
}

func dropCablesToTouchPoints(p *Project) {
	of := map[string]Definition{}
	for _, instance := range p.Instances {
		if at := slices.IndexFunc(p.Definitions, func(d Definition) bool { return d.ID == instance.DefinitionID }); at >= 0 {
			of[instance.ID] = p.Definitions[at]
		}
	}
	onTouchPoint := func(end Endpoint) bool { return of[end.InstanceID].TouchPoint(end.PortID) }
	dropped := map[string]bool{}
	connections := slices.DeleteFunc(slices.Clone(p.Patch.Connections), func(c Connection) bool {
		drop := onTouchPoint(c.From) || onTouchPoint(c.To)
		if drop {
			dropped[c.ID] = true
		}
		return drop
	})
	if len(dropped) == 0 {
		return
	}
	p.Patch.Connections = connections
	p.Patch.Paths = slices.Clone(p.Patch.Paths)
	for i := range p.Patch.Paths {
		p.Patch.Paths[i].ConnectionIDs = slices.DeleteFunc(slices.Clone(p.Patch.Paths[i].ConnectionIDs), func(id string) bool { return dropped[id] })
	}
}
