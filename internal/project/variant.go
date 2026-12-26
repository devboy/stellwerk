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
	Drawing    *Asset                 `json:"drawing,omitempty" yaml:"drawing,omitempty"`
	Ports      map[string]PortLook    `json:"ports,omitempty" yaml:"ports,omitempty"`
	Controls   map[string]ControlLook `json:"controls,omitempty" yaml:"controls,omitempty"`
	Screws     *[]PointMm             `json:"screws,omitempty" yaml:"screws,omitempty"`
}

// PortLook is how a jack differs on a faceplate.
type PortLook struct {
	Color string   `json:"color,omitempty" yaml:"color,omitempty"`
	XMM   *float64 `json:"xMm,omitempty" yaml:"xMm,omitempty"`
	YMM   *float64 `json:"yMm,omitempty" yaml:"yMm,omitempty"`
}

// ControlLook is how a control differs on a faceplate.
type ControlLook struct {
	Color      string   `json:"color,omitempty" yaml:"color,omitempty"`
	CapFinish  Finish   `json:"capFinish,omitempty" yaml:"capFinish,omitempty"`
	BodyColor  string   `json:"bodyColor,omitempty" yaml:"bodyColor,omitempty"`
	BodyFinish Finish   `json:"bodyFinish,omitempty" yaml:"bodyFinish,omitempty"`
	MarkColor  string   `json:"markColor,omitempty" yaml:"markColor,omitempty"`
	Bezel      string   `json:"bezel,omitempty" yaml:"bezel,omitempty"`
	Collar     string   `json:"collar,omitempty" yaml:"collar,omitempty"`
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
	if chosen.PanelAsset != nil || chosen.Drawing != nil {
		d.PanelAsset, d.Drawing = chosen.PanelAsset, chosen.Drawing
	}
	if chosen.Screws != nil {
		d.Screws = chosen.Screws
	}
	ports := append([]Port{}, d.Ports...)
	for i, p := range ports {
		look := chosen.Ports[p.ID]
		ports[i].Color = cmp.Or(look.Color, p.Color)
		ports[i].XMM, ports[i].YMM = moved(look.XMM, look.YMM, p.XMM, p.YMM)
	}
	controls := append([]Control{}, d.Controls...)
	for i, c := range controls {
		look := chosen.Controls[c.ID]
		controls[i].Color, controls[i].CapFinish = cmp.Or(look.Color, c.Color), cmp.Or(look.CapFinish, c.CapFinish)
		controls[i].BodyColor, controls[i].BodyFinish = cmp.Or(look.BodyColor, c.BodyColor), cmp.Or(look.BodyFinish, c.BodyFinish)
		controls[i].MarkColor, controls[i].Bezel, controls[i].Collar = cmp.Or(look.MarkColor, c.MarkColor), cmp.Or(look.Bezel, c.Bezel), cmp.Or(look.Collar, c.Collar)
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
