package project

import (
	"cmp"
	"errors"
	"fmt"
)

// A module with several faceplates is one module with variants: the same hardware, the same jacks and controls.

const maxVariants = 32

// Variant is how a module looks with one of its faceplates. What it does not name is as on the module itself.
type Variant struct {
	ID   string `json:"id" yaml:"id"`
	Name string `json:"name" yaml:"name"`
	// PanelMaker is who made the faceplate, where that is not the maker of the module.
	PanelMaker string                 `json:"panelMaker,omitempty" yaml:"panelMaker,omitempty"`
	Finish     string                 `json:"finish,omitempty" yaml:"finish,omitempty"`
	PanelAsset *Asset                 `json:"panelAsset,omitempty" yaml:"panelAsset,omitempty"`
	Ports      map[string]PortLook    `json:"ports,omitempty" yaml:"ports,omitempty"`
	Controls   map[string]ControlLook `json:"controls,omitempty" yaml:"controls,omitempty"`
	Screws     *[]PointMm             `json:"screws,omitempty" yaml:"screws,omitempty"`
	Screens    *[]Display             `json:"screens,omitempty" yaml:"screens,omitempty"`
	ScrewColor string                 `json:"screwColor,omitempty" yaml:"screwColor,omitempty"`
}

// PortLook is how a jack differs on a faceplate.
type PortLook struct {
	Color       string   `json:"color,omitempty" yaml:"color,omitempty"`
	SleeveColor string   `json:"sleeveColor,omitempty" yaml:"sleeveColor,omitempty"`
	NutColor    string   `json:"nutColor,omitempty" yaml:"nutColor,omitempty"`
	XMM         *float64 `json:"xMm,omitempty" yaml:"xMm,omitempty"`
	YMM         *float64 `json:"yMm,omitempty" yaml:"yMm,omitempty"`
}

// SkirtLook is how a skirt differs on a faceplate. One with a colour and the share of the knob gives a skirt to a
// control that has none.
type SkirtLook struct {
	Color string  `json:"color,omitempty" yaml:"color,omitempty"`
	Knob  float64 `json:"knob,omitempty" yaml:"knob,omitempty"`
	Ink   string  `json:"ink,omitempty" yaml:"ink,omitempty"`
	Dot   string  `json:"dot,omitempty" yaml:"dot,omitempty"`
	Ribs  int     `json:"ribs,omitempty" yaml:"ribs,omitempty"`
}

// ControlLook is how a control differs on a faceplate.
type ControlLook struct {
	Color      string `json:"color,omitempty" yaml:"color,omitempty"`
	CapFinish  Finish `json:"capFinish,omitempty" yaml:"capFinish,omitempty"`
	BodyColor  string `json:"bodyColor,omitempty" yaml:"bodyColor,omitempty"`
	BodyFinish Finish `json:"bodyFinish,omitempty" yaml:"bodyFinish,omitempty"`
	MarkColor  string `json:"markColor,omitempty" yaml:"markColor,omitempty"`
	Bezel      string `json:"bezel,omitempty" yaml:"bezel,omitempty"`
	Collar     string `json:"collar,omitempty" yaml:"collar,omitempty"`
	NutColor   string `json:"nutColor,omitempty" yaml:"nutColor,omitempty"`
	// TurnDeg is how far a toggle's hex nut is turned on this faceplate; upright, 0, says something too.
	TurnDeg *float64 `json:"turnDeg,omitempty" yaml:"turnDeg,omitempty"`
	// Skirt changes the skirt the control has, or gives it one.
	Skirt *SkirtLook `json:"skirt,omitempty" yaml:"skirt,omitempty"`
	// Other knobs come with some faceplates; where they are stays the module's.
	DiameterMM float64  `json:"diameterMm,omitempty" yaml:"diameterMm,omitempty"`
	Grip       string   `json:"grip,omitempty" yaml:"grip,omitempty"`
	Flutes     int      `json:"flutes,omitempty" yaml:"flutes,omitempty"`
	Mark       string   `json:"mark,omitempty" yaml:"mark,omitempty"`
	FaceShare  float64  `json:"faceShare,omitempty" yaml:"faceShare,omitempty"`
	XMM        *float64 `json:"xMm,omitempty" yaml:"xMm,omitempty"`
	YMM        *float64 `json:"yMm,omitempty" yaml:"yMm,omitempty"`
}

func moved(x, y *float64, fromX, fromY float64) (float64, float64) {
	if x != nil {
		fromX = *x
	}
	if y != nil {
		fromY = *y
	}
	return fromX, fromY
}

func changedSkirt(skirt *Skirt, look *SkirtLook) *Skirt {
	if look == nil {
		return skirt
	}
	var shown Skirt
	if skirt != nil {
		shown = *skirt
	}
	shown.Knob = cmp.Or(look.Knob, shown.Knob)
	shown.Color, shown.Ink, shown.Dot = cmp.Or(look.Color, shown.Color), cmp.Or(look.Ink, shown.Ink), cmp.Or(look.Dot, shown.Dot)
	shown.Ribs = cmp.Or(look.Ribs, shown.Ribs)
	return &shown
}

// Shown is the module as a variant of it looks. No variant, or one it does not have, gives the default one.
func (d Definition) Shown(variant string) Definition {
	var chosen *Variant
	for i := range d.Variants {
		if d.Variants[i].ID == variant {
			chosen = &d.Variants[i]
			break
		}
		if d.Variants[i].ID == d.DefaultVariant {
			chosen = &d.Variants[i]
		}
	}
	if chosen == nil {
		return d
	}
	d.Finish = cmp.Or(chosen.Finish, d.Finish)
	if chosen.PanelAsset != nil {
		d.PanelAsset = chosen.PanelAsset
	}
	if chosen.Screws != nil {
		d.Screws = chosen.Screws
	}
	if chosen.Screens != nil {
		d.Screens = chosen.Screens
	}
	d.ScrewColor = cmp.Or(chosen.ScrewColor, d.ScrewColor)
	ports := append([]Port{}, d.Ports...)
	for i, p := range ports {
		look := chosen.Ports[p.ID]
		ports[i].Color, ports[i].SleeveColor = cmp.Or(look.Color, p.Color), cmp.Or(look.SleeveColor, p.SleeveColor)
		ports[i].NutColor = cmp.Or(look.NutColor, p.NutColor)
		ports[i].XMM, ports[i].YMM = moved(look.XMM, look.YMM, p.XMM, p.YMM)
	}
	controls := append([]Control{}, d.Controls...)
	for i, c := range controls {
		look := chosen.Controls[c.ID]
		controls[i].Color, controls[i].CapFinish = cmp.Or(look.Color, c.Color), cmp.Or(look.CapFinish, c.CapFinish)
		controls[i].BodyColor, controls[i].BodyFinish = cmp.Or(look.BodyColor, c.BodyColor), cmp.Or(look.BodyFinish, c.BodyFinish)
		controls[i].MarkColor, controls[i].Bezel, controls[i].Collar = cmp.Or(look.MarkColor, c.MarkColor), cmp.Or(look.Bezel, c.Bezel), cmp.Or(look.Collar, c.Collar)
		controls[i].Grip, controls[i].Flutes = cmp.Or(look.Grip, c.Grip), cmp.Or(look.Flutes, c.Flutes)
		controls[i].Mark, controls[i].FaceShare = cmp.Or(look.Mark, c.Mark), cmp.Or(look.FaceShare, c.FaceShare)
		controls[i].NutColor = cmp.Or(look.NutColor, c.NutColor)
		if look.TurnDeg != nil {
			controls[i].TurnDeg = *look.TurnDeg
		}
		controls[i].Skirt = changedSkirt(c.Skirt, look.Skirt)
		controls[i].DiameterMM = cmp.Or(look.DiameterMM, c.DiameterMM)
		controls[i].XMM, controls[i].YMM = moved(look.XMM, look.YMM, c.XMM, c.YMM)
	}
	d.Ports, d.Controls = ports, controls
	return d
}

// validVariants checks every look as the module it gives, so that a variant can do nothing a module could not.
func validVariants(d Definition) error {
	if len(d.Variants) == 0 {
		if d.DefaultVariant != "" {
			return fmt.Errorf("definition %s has a default variant but no variants", d.ID)
		}
		return nil
	}
	if len(d.Variants) > maxVariants {
		return fmt.Errorf("definition %s has too many variants", d.ID)
	}
	ports, controls := map[string]bool{}, map[string]bool{}
	for _, p := range d.Ports {
		ports[p.ID] = true
	}
	for _, c := range d.Controls {
		controls[c.ID] = true
	}
	seen := map[string]bool{}
	for _, v := range d.Variants {
		if !id(v.ID) || v.Name == "" || seen[v.ID] {
			return fmt.Errorf("definition %s has an unnamed or repeated variant %q", d.ID, v.ID)
		}
		seen[v.ID] = true
		for port := range v.Ports {
			if !ports[port] {
				return fmt.Errorf("variant %s of %s names a jack the module does not have: %s", v.ID, d.ID, port)
			}
		}
		for control := range v.Controls {
			if !controls[control] {
				return fmt.Errorf("variant %s of %s names a control the module does not have: %s", v.ID, d.ID, control)
			}
		}
		shown := d.Shown(v.ID)
		shown.Variants, shown.DefaultVariant = nil, ""
		if err := ValidateDefinition(shown); err != nil {
			return fmt.Errorf("variant %s: %w", v.ID, err)
		}
	}
	if !seen[d.DefaultVariant] {
		return errors.New("definition " + d.ID + " has no default variant")
	}
	return nil
}
