package project

import (
	"fmt"
	"regexp"
	"slices"
)

// How hardware looks and moves: which of the optional fields a jack, control or module may carry.

const (
	maxScreens = 32
	maxScrews  = 32
	maxSockets = 32
)

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// shapeOf is the hardware a control is built as: its physical type, or the one its kind stands for.
func shapeOf(c Control) string {
	if c.PhysicalType == "" && c.Kind == KindSwitch {
		return string(TypeToggle)
	}
	if c.PhysicalType == "" {
		return string(c.Kind)
	}
	return string(c.PhysicalType)
}

func validMidiType(p Port) bool {
	return p.MidiType == "" || slices.Contains(p.MidiType.Values(), p.MidiType) && p.MIDI() && (p.Socket == "" || p.Socket == "6.35")
}

func validPortLook(p Port) bool {
	// A socket with a shell of its own has no nut to colour and no sleeve, and a pin has no nut at all.
	own := p.Socket == SocketDIN || p.Socket == SocketDINRing || p.Socket == SocketBNC || p.Socket == SocketPin
	if p.Socket == SocketPin && p.Nut != "" {
		return false
	}
	return optionalColor(p.Color) && optionalColor(p.SleeveColor) && optionalColor(p.NutColor) && (p.SleeveColor == "" && p.NutColor == "" || !own) &&
		slices.Contains(portNuts, p.Nut) && (p.Socket == "" || slices.Contains(p.Socket.Values(), p.Socket)) && validTurn(p.TurnDeg)
}

// maxRiseMM is more than any knob or lever stands out.
const maxRiseMM = 60

// validRise accepts a height for what stands on the panel by itself: a knob or lever has room for its foot in it, and
// what is flat, runs in a slot or is only a screw has none.
func validRise(c Control, shape string, round bool) bool {
	least := 1.0
	switch {
	case c.RiseMM == 0:
		return true
	case round && c.Drive == "", shape == "toggle" && c.Keycap == nil:
		least = 5
	case shape != "toggle" && (c.Kind != KindButton || shape == "touchpad"):
		return false
	}
	return c.RiseMM >= least && c.RiseMM <= maxRiseMM
}

func validTurn(degrees float64) bool { return finite(degrees) && degrees >= -360 && degrees <= 360 }

var (
	grips    = []string{"", "knurled", "fluted", "scalloped", "notched", "keyed", "lobed", "smooth", "beak", "faceted", "bar", "ball", "lit", "rounded", "crossfader", "stick", "pad"}
	marks    = []string{"", "line", "dot", "pip", "tab", "stripe", "bar", "ridge", "lug", "triangle", "none"}
	portNuts = []string{"", "hex", "slotted", "round"}
	drives   = []string{"", "slot", "hex"}
)

var points = []string{"", "left", "right"}

// ValidHexColor reports whether hardware can be this colour: six hex digits.
func ValidHexColor(color string) bool { return hexColor.MatchString(color) }

func optionalColor(color string) bool { return color == "" || hexColor.MatchString(color) }

// validShape checks what only some sorts of control have to their outline.
func validShape(c Control, shape string, round bool) bool {
	slotted := shape == "slide" || shape == "fader"
	capGrip := c.Grip == "ball" || c.Grip == "lit" || c.Grip == "rounded" || c.Grip == "crossfader"
	pad := c.Grip == "pad"
	stick := c.Grip == "stick"
	if !slices.Contains(grips, c.Grip) || capGrip && !slotted || stick && shape != "joystick" || pad && (c.Kind != KindButton || c.Keycap == nil) || c.Grip != "" && !capGrip && !stick && !pad && !round || c.Flutes < 0 || c.Flutes > 64 || c.Flutes != 0 && !round {
		return false
	}
	if !slices.Contains(drives, c.Drive) || c.Drive != "" && (!round || c.Grip != "" || c.Mark != "" || c.Skirt != nil) {
		return false
	}
	if c.Nut != "" && (c.Nut != "round" || shape != "toggle" || c.Keycap != nil) {
		return false
	}
	if !slices.Contains(marks, c.Mark) || (c.Mark != "" || c.MarkColor != "" || c.FaceShare != 0 || c.Skirt != nil) && !round && !slotted {
		return false
	}
	if !finite(c.FaceShare) || c.FaceShare < 0 || c.FaceShare > 1 || !optionalColor(c.MarkColor) || !optionalColor(c.Bezel) || !optionalColor(c.Collar) || !optionalColor(c.NutColor) {
		return false
	}
	if s := c.Skirt; s != nil && (!round || !hexColor.MatchString(s.Color) || !optionalColor(s.Ink) || !optionalColor(s.Dot) || !s.Finish.Valid() || s.Ink != "" && (s.Dot != "" || s.Ribs != 0 || s.Finish != "") || !(s.Knob > 0 && s.Knob < 1) || s.Ribs < 0 || s.Ribs > 64 || s.Sign != "" && (s.Sign != "triangle" || s.Dot == "")) {
		return false
	}
	// A ridge is moulded on a skirt that turns.
	if c.Mark == "ridge" && (c.Skirt == nil || c.Skirt.Ink != "") {
		return false
	}
	longest := 100.0
	if shape == "touchpad" {
		longest = 300 // a touch surface can take a whole side
	}
	if k := c.Keycap; k != nil && (c.Kind != KindButton && shape != "toggle" || !(k.WidthMM > 0 && k.WidthMM <= longest && k.HeightMM > 0 && k.HeightMM <= longest) || !slices.Contains(points, k.Point) || k.Point != "" && (k.Oval || c.Kind != KindButton) || k.Flat && (shape != "touchpad" || k.Point != "" || k.Dish)) {
		return false
	}
	nut := shape == "toggle" && c.Keycap == nil
	turned := c.TurnDeg != 0
	return (c.Bezel == "" || c.Kind == KindButton) && (c.Collar == "" || shape == "toggle") && (c.NutColor == "" || nut) &&
		(!turned || nut && finite(c.TurnDeg) && c.TurnDeg >= -360 && c.TurnDeg <= 360)
}

func validControlHardware(c Control) error {
	shape := shapeOf(c)
	levered := shape == "toggle" || shape == "slide" || shape == "fader"
	round := shape == "knob" || shape == "encoder" || shape == "rotary-selector"
	if !finite(c.TravelMM) || c.TravelMM < 0 || c.TravelMM > 200 || c.TravelMM != 0 && shape != "slide" && shape != "fader" || c.Axis != "" && (c.Axis != AxisHorizontal || !levered) {
		return fmt.Errorf("invalid control slot geometry %s", c.ID)
	}
	if c.AngleDeg != 0 && (!levered || c.Axis != "" || !finite(c.AngleDeg) || c.AngleDeg < -180 || c.AngleDeg > 180) {
		return fmt.Errorf("invalid control angle %s", c.ID)
	}
	slotted := shape == "slide" || shape == "fader"
	for _, size := range []float64{c.CapWidthMM, c.CapLengthMM} {
		if size != 0 && (!slotted || !finite(size) || size < 0 || size > 100) {
			return fmt.Errorf("invalid cap size %s", c.ID)
		}
	}
	capped := c.Kind == KindButton && (shape != "touchpad" || c.Keycap != nil)
	if c.Color != "" && (!levered && !round && !capped || !hexColor.MatchString(c.Color)) {
		return fmt.Errorf("invalid control color %s", c.ID)
	}
	if c.CapFinish != "" && (!round && !capped || !c.CapFinish.Valid()) {
		return fmt.Errorf("invalid cap finish %s", c.ID)
	}
	if (c.BodyColor != "" || c.BodyFinish != "") && (!round || !c.BodyFinish.Valid() || c.BodyFinish == FinishClear || c.BodyColor != "" && !hexColor.MatchString(c.BodyColor)) {
		return fmt.Errorf("invalid knob look %s", c.ID)
	}
	if (c.StartDeg != nil || c.EndDeg != nil) && (shape != "rotary-selector" && c.Kind != KindKnob || !validSweep(c.StartDeg, c.EndDeg)) {
		return fmt.Errorf("invalid control angles %s", c.ID)
	}
	if !validShape(c, shape, round) {
		return fmt.Errorf("invalid control shape %s", c.ID)
	}
	if !validRise(c, shape, round) {
		return fmt.Errorf("invalid control height %s", c.ID)
	}
	if c.Kind == KindJoystick && (c.Min != nil || c.Max != nil || c.Step != nil || len(c.Options) != 0) {
		return fmt.Errorf("a joystick has no range or options: %s", c.ID)
	}
	if c.Kind == KindTouchPoint && (c.Min != nil || c.Max != nil || c.Step != nil || len(c.Options) != 0 || c.Default != nil || c.Keycap != nil) {
		return fmt.Errorf("a touch point has nothing to set: %s", c.ID)
	}
	return nil
}

// Valid accepts a known finish, or none.
func (f Finish) Valid() bool { return f == "" || slices.Contains(f.Values(), f) }

// validDetents reports whether the positions of a rotary selector follow from its range and step; its values are numbers.
func validDetents(c Control) bool {
	if c.Min == nil || c.Max == nil || c.Step == nil || !finite(*c.Min) || !finite(*c.Max) || *c.Min > *c.Max || !finite(*c.Step) || *c.Step <= 0 {
		return false
	}
	return !slices.ContainsFunc(c.Options, func(option string) bool { return option != "" })
}

// validSweep accepts a clockwise turn of less than a full circle, given by both its ends.
func validSweep(start, end *float64) bool {
	return start != nil && end != nil && finite(*start) && finite(*end) && *start >= -360 && *end <= 360 && *start < *end && *end-*start < 360
}

func validScreens(d Definition) bool {
	if d.Screens == nil {
		return true
	}
	const slack = 1e-9
	width := d.HP * HPMillimetres
	for _, r := range *d.Screens {
		if !optionalColor(r.Color) || !finite(r.X) || !finite(r.Y) || !finite(r.Width) || !finite(r.Height) || r.X < 0 || r.Y < 0 || r.Width <= 0 || r.Height <= 0 || r.X+r.Width > width+slack || r.Y+r.Height > d.PanelHeightMM+slack {
			return false
		}
	}
	return len(*d.Screens) <= maxScreens
}

func validScrewHeads(d Definition) bool {
	for _, head := range d.ScrewHeads {
		if !finite(head.X) || !finite(head.Y) || head.X < 0 || head.Y < 0 || head.X > d.HP*HPMillimetres || head.Y > d.PanelHeightMM || !(head.DiameterMM > 0 && head.DiameterMM <= 20) || !optionalColor(head.Color) || !slices.Contains(drives, head.Drive) {
			return false
		}
	}
	return len(d.ScrewHeads) <= maxScrews
}

func validSockets(d Definition) bool {
	for _, s := range d.Sockets {
		if !slices.Contains(s.Socket.Values(), s.Socket) || !finite(s.X) || !finite(s.Y) || s.X < 0 || s.Y < 0 || s.X > d.HP*HPMillimetres || s.Y > d.PanelHeightMM || !(s.WidthMM > 0 && s.WidthMM <= 40) || !validTurn(s.TurnDeg) || !optionalColor(s.Color) {
			return false
		}
	}
	return len(d.Sockets) <= maxSockets
}

func validScrews(d Definition) bool {
	if !optionalColor(d.ScrewColor) {
		return false
	}
	if d.Screws == nil {
		return true
	}
	for _, at := range *d.Screws {
		if !finite(at.X) || !finite(at.Y) || at.X < 0 || at.Y < 0 || at.X > d.HP*HPMillimetres || at.Y > d.PanelHeightMM {
			return false
		}
	}
	return len(*d.Screws) <= maxScrews
}
