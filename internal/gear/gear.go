// Package gear is what stands beside racks: devices with a top to play and a back, some a front too, to plug into. Their faces are made of
// the same jacks, controls and screens as a module, so they are checked, drawn and built by the same rules.
package gear

import (
	"fmt"
	"math"
	"slices"

	"github.com/devboy/stellwerk/internal/project"
)

// Gear is one device in millimetres.
type Gear struct {
	// ID is "maker/model".
	ID           string `json:"id"`
	Manufacturer string `json:"manufacturer"`
	Model        string `json:"model"`
	// Description says in a few words what it is.
	Description string `json:"description"`
	// Size is what it takes up with everything that sticks out: knobs, jacks and feet. What it is deeper than the body
	// sticks out at the back.
	Size project.Dimensions3 `json:"size"`
	Body GearBody            `json:"body"`
	Top  GearFace            `json:"top"`
	Back GearFace            `json:"back"`
	// Front is there if the front edge carries something, such as a headphone socket.
	Front *GearFace `json:"front,omitempty"`
	// Left and Right are those of someone in front of it, there if a side wall carries something.
	Left    *GearFace        `json:"left,omitempty"`
	Right   *GearFace        `json:"right,omitempty"`
	Sources []project.Source `json:"sources"`
	// Kind is what the device is, the main thing first, in the words one looks for it by.
	Kind []Kind `json:"kind,omitempty"`
}

// Kind is one of the words a device is looked for by.
type Kind string

const (
	KindSynth       Kind = "synth"
	KindDrumMachine Kind = "drum-machine"
	KindSampler     Kind = "sampler"
	KindSequencer   Kind = "sequencer"
	KindGroovebox   Kind = "groovebox"
	KindMixer       Kind = "mixer"
	KindEffect      Kind = "effect"
	KindInterface   Kind = "interface"
	KindController  Kind = "controller"
	KindRecorder    Kind = "recorder"
	KindClock       Kind = "clock"
	KindUtility     Kind = "utility"
)

func (Kind) Values() []Kind {
	return []Kind{KindSynth, KindDrumMachine, KindSampler, KindSequencer, KindGroovebox, KindMixer, KindEffect, KindInterface, KindController, KindRecorder, KindClock, KindUtility}
}

// maxKinds is how many words one device can have.
const maxKinds = 3

func validKinds(g Gear) error {
	for i, kind := range g.Kind {
		if len(g.Kind) > maxKinds || !slices.Contains(kind.Values(), kind) || slices.Contains(g.Kind[:i], kind) {
			return fmt.Errorf("%s has an invalid or repeated kind %q", g.ID, kind)
		}
	}
	return nil
}

// GearBody is the case alone, in few enough figures to build it from.
type GearBody struct {
	WidthMM float64 `json:"widthMm"`
	DepthMM float64 `json:"depthMm"`
	// HeightMM is that of the back, without the feet. FrontHeightMM is given where the top slopes down to the front.
	HeightMM      float64 `json:"heightMm"`
	FrontHeightMM float64 `json:"frontHeightMm,omitempty"`
	// EdgeMM rounds every edge.
	EdgeMM float64 `json:"edgeMm,omitempty"`
	FeetMM float64 `json:"feetMm,omitempty"`
	Color  string  `json:"color"`
	// Finish is what it is made of; without one it is painted.
	Finish project.Finish `json:"finish,omitempty"`
	Recess *GearRecess    `json:"recess,omitempty"`
}

// GearRecess is a flat field sunk into sides of the case, the same distance from every edge of each.
type GearRecess struct {
	Sides    []RecessSide `json:"sides"`
	MarginMM float64      `json:"marginMm"`
	DepthMM  float64      `json:"depthMm"`
	// CornerMM rounds the corners of the field.
	CornerMM float64 `json:"cornerMm,omitempty"`
}

// RecessSide is a side of the case, left and right as seen from the front.
type RecessSide string

const (
	RecessFront RecessSide = "front"
	RecessLeft  RecessSide = "left"
	RecessRight RecessSide = "right"
)

func (RecessSide) Values() []RecessSide { return []RecessSide{RecessFront, RecessLeft, RecessRight} }

const maxRecessMM = 10

// fits reports whether the field leaves a rim and has room on the lowest side of the body.
func (r GearRecess) fits(b GearBody) bool {
	for i, side := range r.Sides {
		if !slices.Contains(side.Values(), side) || slices.Contains(r.Sides[:i], side) {
			return false
		}
	}
	room := min(b.WidthMM, b.DepthMM, b.frontMM())/2 - r.MarginMM
	return len(r.Sides) > 0 && r.MarginMM > b.EdgeMM && r.DepthMM > 0 && r.DepthMM <= maxRecessMM && r.CornerMM >= 0 && r.CornerMM < room
}

// GearFace is what a side of the case carries, measured from its top left corner as someone looking at it sees it: the
// top and the front from the front, the back from behind, a side wall from beside. Where the top slopes down, a side wall
// is measured from the height of the back.
type GearFace struct {
	Finish     string                `json:"finish"`
	Ports      []project.Port        `json:"ports"`
	Controls   []project.Control     `json:"controls"`
	Screens    []project.Display     `json:"screens,omitempty"`
	ScrewHeads []project.ScrewHead   `json:"screwHeads,omitempty"`
	Sockets    []project.PanelSocket `json:"sockets,omitempty"`
}

// Side is a face of a device.
type Side string

const (
	Top   Side = "top"
	Back  Side = "back"
	Front Side = "front"
	Left  Side = "left"
	Right Side = "right"
)

// on gives what a side carries, or nil.
func (g Gear) on(side Side) *GearFace {
	return map[Side]*GearFace{Top: &g.Top, Back: &g.Back, Front: g.Front, Left: g.Left, Right: g.Right}[side]
}

// Sides are those the device has something on.
func (g Gear) Sides() []Side {
	return slices.DeleteFunc([]Side{Top, Back, Front, Left, Right}, func(side Side) bool { return g.on(side) == nil })
}

// Face is a side as the panel of a module, which is how everything that knows panels takes it.
func (g Gear) Face(side Side) project.Definition {
	face, width, height := *g.on(side), g.Body.WidthMM, g.Body.HeightMM
	switch side {
	case Top:
		height = g.Body.topMM()
	case Front:
		height = g.Body.frontMM()
	case Left, Right:
		width = g.Body.DepthMM
	}
	screens, screws := face.Screens, []project.PointMm{}
	return project.Definition{
		ID: g.ID + "." + string(side), Manufacturer: g.Manufacturer, Model: g.Model,
		HP: width / project.HPMillimetres, PanelHeightMM: height,
		Finish: face.Finish, Ports: face.Ports, Controls: face.Controls, Screens: &screens, ScrewHeads: face.ScrewHeads, Sockets: face.Sockets,
		Screws: &screws, Sources: g.Sources,
	}
}

func (b GearBody) frontMM() float64 {
	if b.FrontHeightMM == 0 {
		return b.HeightMM
	}
	return b.FrontHeightMM
}

// topMM is how deep the top is along its slope.
func (b GearBody) topMM() float64 { return math.Hypot(b.DepthMM, b.HeightMM-b.frontMM()) }

// Validate checks one device.
func (g Gear) Validate() error {
	if err := validKinds(g); err != nil {
		return err
	}
	b, s := g.Body, g.Size
	if g.Description == "" || len(g.Sources) == 0 {
		return fmt.Errorf("%s says what it is and where its figures are from", g.ID)
	}
	if !(b.WidthMM > 0 && b.DepthMM > 0 && b.HeightMM > 0 && b.FrontHeightMM >= 0 && b.FrontHeightMM <= b.HeightMM && b.EdgeMM >= 0 && b.FeetMM >= 0) ||
		2*b.EdgeMM > min(b.WidthMM, b.DepthMM, b.HeightMM) || !project.ValidHexColor(b.Color) || !b.Finish.Valid() || b.Recess != nil && !b.Recess.fits(b) {
		return fmt.Errorf("%s has an impossible body", g.ID)
	}
	if s.WidthMM < b.WidthMM || s.DepthMM < b.DepthMM || s.HeightMM < b.HeightMM+b.FeetMM || s.WidthMM > 1000 || s.DepthMM > 1000 || s.HeightMM > 1000 {
		return fmt.Errorf("%s does not fit into its own size", g.ID)
	}
	ids := map[string]bool{}
	for _, side := range g.Sides() {
		face := g.Face(side)
		if err := project.ValidateDefinition(face); err != nil {
			return err
		}
		// A cable or a value names a jack or a control without its side.
		for _, x := range face.Ports {
			if ids["port "+x.ID] {
				return fmt.Errorf("%s has two jacks %s", g.ID, x.ID)
			}
			ids["port "+x.ID] = true
		}
		for _, x := range face.Controls {
			if ids["control "+x.ID] {
				return fmt.Errorf("%s has two controls %s", g.ID, x.ID)
			}
			ids["control "+x.ID] = true
		}
	}
	return nil
}

// ValidateValues checks settings against the controls of the device.
func (g Gear) ValidateValues(values map[string]any) error {
	left := len(values)
	for _, side := range g.Sides() {
		for _, control := range g.Face(side).Controls {
			value, given := values[control.ID]
			if !given {
				continue
			}
			left--
			if err := project.ValidateControlValue(control, value); err != nil {
				return fmt.Errorf("%s: %w", control.Label, err)
			}
		}
	}
	if left > 0 {
		return fmt.Errorf("the %s has no such control", g.Model)
	}
	return nil
}

// Catalog gives the gear there is.
type Catalog interface {
	Gear() ([]Gear, error)
}

// List is a catalog that is there already.
type List []Gear

func (l List) Gear() ([]Gear, error) { return l, nil }
