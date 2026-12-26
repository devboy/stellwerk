package library

import (
	"cmp"
	"maps"

	"github.com/devboy/stellwerk/internal/project"
)

// What a part is, how large it is and what colour it has is the library's to say. A rack from before keeps its own copy
// of its modules, so it takes these over; where a part is, what it is called and how it is set stay as they were.

// Informed is the modules with what the known library says about their jacks and controls.
func Informed(modules []project.Definition, known Library) []project.Definition {
	at := map[string]project.Definition{}
	for _, d := range known {
		at[d.ID] = d
	}
	informed := make([]project.Definition, len(modules))
	for i, d := range modules {
		informed[i] = d
		if facts, found := at[d.ID]; found {
			informed[i] = informedOne(d, facts)
		}
	}
	return informed
}

func informedOne(d, facts project.Definition) project.Definition {
	ports, controls := map[string]project.Port{}, map[string]project.Control{}
	for _, p := range facts.Ports {
		ports[p.ID] = p
	}
	for _, c := range facts.Controls {
		controls[c.ID] = c
	}
	d.Ports = append([]project.Port{}, d.Ports...)
	for i := range d.Ports {
		if fact, found := ports[d.Ports[i].ID]; found {
			p := &d.Ports[i]
			p.DiameterMM = cmp.Or(fact.DiameterMM, p.DiameterMM)
			p.Color, p.SleeveColor = cmp.Or(fact.Color, p.Color), cmp.Or(fact.SleeveColor, p.SleeveColor)
			p.Nut, p.Socket = cmp.Or(fact.Nut, p.Nut), cmp.Or(fact.Socket, p.Socket)
			p.TurnDeg, p.NutColor = cmp.Or(fact.TurnDeg, p.TurnDeg), cmp.Or(fact.NutColor, p.NutColor)
		}
	}
	d.Controls = append([]project.Control{}, d.Controls...)
	for i := range d.Controls {
		fact, found := controls[d.Controls[i].ID]
		// A control that has become something else keeps what was said about it.
		if c := &d.Controls[i]; found && fact.Kind == c.Kind {
			c.PhysicalType = cmp.Or(fact.PhysicalType, c.PhysicalType)
			c.DiameterMM = cmp.Or(fact.DiameterMM, c.DiameterMM)
			c.TravelMM = cmp.Or(fact.TravelMM, c.TravelMM)
			if fact.Axis != "" || fact.AngleDeg != 0 {
				c.Axis, c.AngleDeg = fact.Axis, fact.AngleDeg
			}
			c.CapWidthMM, c.CapLengthMM = cmp.Or(fact.CapWidthMM, c.CapWidthMM), cmp.Or(fact.CapLengthMM, c.CapLengthMM)
			c.Color, c.CapFinish = cmp.Or(fact.Color, c.Color), cmp.Or(fact.CapFinish, c.CapFinish)
			c.BodyColor, c.BodyFinish = cmp.Or(fact.BodyColor, c.BodyColor), cmp.Or(fact.BodyFinish, c.BodyFinish)
			c.Grip, c.Flutes = cmp.Or(fact.Grip, c.Grip), cmp.Or(fact.Flutes, c.Flutes)
			c.Mark, c.MarkColor = cmp.Or(fact.Mark, c.Mark), cmp.Or(fact.MarkColor, c.MarkColor)
			c.FaceShare = cmp.Or(fact.FaceShare, c.FaceShare)
			c.Drive, c.Nut = cmp.Or(fact.Drive, c.Drive), cmp.Or(fact.Nut, c.Nut)
			c.Skirt, c.Keycap = cmp.Or(fact.Skirt, c.Skirt), cmp.Or(fact.Keycap, c.Keycap)
			c.Bezel, c.Collar = cmp.Or(fact.Bezel, c.Bezel), cmp.Or(fact.Collar, c.Collar)
			c.NutColor, c.TurnDeg = cmp.Or(fact.NutColor, c.NutColor), cmp.Or(fact.TurnDeg, c.TurnDeg)
			c.StartDeg, c.EndDeg = cmp.Or(fact.StartDeg, c.StartDeg), cmp.Or(fact.EndDeg, c.EndDeg)
		}
	}
	d.Variants = append([]project.Variant(nil), d.Variants...)
	for i, v := range d.Variants {
		for _, fact := range facts.Variants {
			if fact.ID == v.ID {
				d.Variants[i].Ports, d.Variants[i].Controls = overlaid(v.Ports, fact.Ports), overlaid(v.Controls, fact.Controls)
			}
		}
	}
	return d
}

// overlaid is what a faceplate says about its parts, with what the library knows about them on top.
func overlaid[Look any](own, known map[string]Look) map[string]Look {
	if len(known) == 0 {
		return own
	}
	both := maps.Clone(known)
	for id, look := range own {
		if _, found := both[id]; !found {
			both[id] = look
		}
	}
	return both
}
