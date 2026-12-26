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
	// sticks out at the back, but for keys that hang over the front.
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
	// HeightMM is that of the back, without the feet. FrontHeightMM is given where the top slopes, down or up to the front.
	HeightMM      float64 `json:"heightMm"`
	FrontHeightMM float64 `json:"frontHeightMm,omitempty"`
	// EdgeMM rounds every edge.
	EdgeMM float64 `json:"edgeMm,omitempty"`
	FeetMM float64 `json:"feetMm,omitempty"`
	Color  string  `json:"color"`
	// Finish is what it is made of; without one it is painted.
	Finish   project.Finish `json:"finish,omitempty"`
	Recesses []GearRecess   `json:"recesses,omitempty"`
}

// GearRecess is a flat field sunk into one side of the case. Where a margin is none, the field runs out over that edge:
// with a left and a right one only, a panel lies between two cheeks.
type GearRecess struct {
	Side      RecessSide    `json:"side"`
	MarginsMM RecessMargins `json:"marginsMm"`
	DepthMM   float64       `json:"depthMm"`
	// CornerMM rounds the corners, where no field of the device runs out over an edge.
	CornerMM float64 `json:"cornerMm,omitempty"`
}

// RecessMargins are how far the field stays from the edges of its side, as someone looking at that sees them.
type RecessMargins struct {
	Top    float64 `json:"top,omitempty"`
	Right  float64 `json:"right,omitempty"`
	Bottom float64 `json:"bottom,omitempty"`
	Left   float64 `json:"left,omitempty"`
}

// RecessSide is a side of the case that can have a field, left and right as seen from the front.
type RecessSide string

const (
	RecessTop   RecessSide = "top"
	RecessFront RecessSide = "front"
	RecessLeft  RecessSide = "left"
	RecessRight RecessSide = "right"
)

func (RecessSide) Values() []RecessSide {
	return []RecessSide{RecessTop, RecessFront, RecessLeft, RecessRight}
}

// sizeOf gives how wide and high a side is, at the lower end of a sloping top, and how thick the case is behind it.
func (b GearBody) sizeOf(side RecessSide) (width, height, thick float64) {
	low := min(b.HeightMM, b.frontMM())
	switch side {
	case RecessTop:
		return b.WidthMM, b.topMM(), low * b.DepthMM / b.topMM()
	case RecessFront:
		return b.WidthMM, low, b.DepthMM
	default:
		return b.DepthMM, low, b.WidthMM
	}
}

// open reports whether the field runs out over an edge.
func (r GearRecess) open() bool {
	m := r.MarginsMM
	return min(m.Top, m.Right, m.Bottom, m.Left) == 0
}

// fits reports whether the field leaves rims wider than this and a floor below it.
func (r GearRecess) fits(b GearBody, least float64) bool {
	if !slices.Contains(r.Side.Values(), r.Side) {
		return false
	}
	width, height, thick := b.sizeOf(r.Side)
	m, rims := r.MarginsMM, 0
	for _, margin := range []float64{m.Top, m.Right, m.Bottom, m.Left} {
		if margin == 0 {
			continue
		}
		if margin <= least {
			return false
		}
		rims++
	}
	return rims > 0 && r.DepthMM > 0 && r.DepthMM+2*b.EdgeMM < thick && r.CornerMM >= 0 &&
		m.Left+m.Right+2*r.CornerMM < width && m.Top+m.Bottom+2*r.CornerMM < height
}

// toward gives the margin of a field towards another side, or false where that one is across from it.
func (r GearRecess) toward(side RecessSide) (float64, bool) {
	m := r.MarginsMM
	switch [2]RecessSide{r.Side, side} {
	case [2]RecessSide{RecessTop, RecessLeft}, [2]RecessSide{RecessFront, RecessLeft}, [2]RecessSide{RecessRight, RecessFront}:
		return m.Left, true
	case [2]RecessSide{RecessTop, RecessRight}, [2]RecessSide{RecessFront, RecessRight}, [2]RecessSide{RecessLeft, RecessFront}:
		return m.Right, true
	case [2]RecessSide{RecessFront, RecessTop}, [2]RecessSide{RecessLeft, RecessTop}, [2]RecessSide{RecessRight, RecessTop}:
		return m.Top, true
	case [2]RecessSide{RecessTop, RecessFront}:
		return m.Bottom, true
	}
	return 0, false
}

// apart reports whether two fields leave a piece of the case between them.
func (b GearBody) apart(r, other GearRecess) bool {
	width, height, thick := b.sizeOf(r.Side)
	between := 2 * b.EdgeMM
	if r.Side == other.Side {
		m, o := r.MarginsMM, other.MarginsMM
		across := max(o.Left-(width-m.Right), m.Left-(width-o.Right))
		along := max(o.Top-(height-m.Bottom), m.Top-(height-o.Bottom))
		return max(across, along) > between
	}
	if margin, beside := r.toward(other.Side); beside {
		back, _ := other.toward(r.Side)
		return margin > other.DepthMM || back > r.DepthMM
	}
	return r.DepthMM+other.DepthMM+between < thick
}

// validRecesses reports whether every field fits and none meets another. Where one runs out over an edge the case is
// built of blocks: every rim is then rounded on both sides, and no field has round corners.
func (b GearBody) validRecesses() bool {
	least, blocks := b.EdgeMM, slices.ContainsFunc(b.Recesses, GearRecess.open)
	if blocks {
		least *= 2
	}
	for i, r := range b.Recesses {
		if !r.fits(b, least) || blocks && r.CornerMM != 0 || slices.ContainsFunc(b.Recesses[:i], func(other GearRecess) bool { return !b.apart(r, other) }) {
			return false
		}
	}
	return true
}

// GearFace is what a side of the case carries, measured from its top left corner as someone looking at it sees it: the
// top and the front from the front, the back from behind, a side wall from beside. Where the top slopes, a side wall
// is measured from the height of its higher end.
type GearFace struct {
	Finish     string                `json:"finish"`
	Ports      []project.Port        `json:"ports"`
	Controls   []project.Control     `json:"controls"`
	Screens    []project.Display     `json:"screens,omitempty"`
	ScrewHeads []project.ScrewHead   `json:"screwHeads,omitempty"`
	Sockets    []project.PanelSocket `json:"sockets,omitempty"`
	// Keyboard is on the top alone. Its white keys may hang over the front edge.
	Keyboard *project.Keyboard `json:"keyboard,omitempty"`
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
		width, height = g.Body.DepthMM, max(g.Body.HeightMM, g.Body.frontMM())
	}
	screens, screws := face.Screens, []project.PointMm{}
	return project.Definition{
		ID: g.ID + "." + string(side), Manufacturer: g.Manufacturer, Model: g.Model,
		HP: width / project.HPMillimetres, PanelHeightMM: height,
		Finish: face.Finish, Ports: face.Ports, Controls: face.Controls, Screens: &screens, ScrewHeads: face.ScrewHeads, Sockets: face.Sockets, Keyboard: face.Keyboard,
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
	if !(b.WidthMM > 0 && b.DepthMM > 0 && b.HeightMM > 0 && b.FrontHeightMM >= 0 && b.EdgeMM >= 0 && b.FeetMM >= 0) ||
		2*b.EdgeMM > min(b.WidthMM, b.DepthMM, b.HeightMM, b.frontMM()) || !project.ValidHexColor(b.Color) || !b.Finish.Valid() || !b.validRecesses() {
		return fmt.Errorf("%s has an impossible body", g.ID)
	}
	hang := 0.0
	if keyboard := g.Top.Keyboard; keyboard != nil {
		hang = keyboard.Hang(b.topMM())
	}
	if s.WidthMM < b.WidthMM || s.DepthMM < b.DepthMM+hang || s.HeightMM < max(b.HeightMM, b.frontMM())+b.FeetMM || s.WidthMM > 1000 || s.DepthMM > 1000 || s.HeightMM > 1000 {
		return fmt.Errorf("%s does not fit into its own size", g.ID)
	}
	ids := map[string]bool{}
	for _, side := range g.Sides() {
		face := g.Face(side)
		if err := project.ValidateDefinition(face); err != nil {
			return err
		}
		if side != Top && face.Keyboard != nil {
			return fmt.Errorf("%s has a keyboard on its %s", g.ID, side)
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
