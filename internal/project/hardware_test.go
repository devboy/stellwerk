package project

import "testing"

func hardwareModule() Definition {
	return Definition{ID: "d", Manufacturer: "m", Model: "n", HP: 4, PanelHeightMM: 128.5, Ports: []Port{}, Controls: []Control{}, Sources: []Source{}}
}

func TestHardwareFieldsAreAcceptedOnlyWhereTheyMeanSomething(t *testing.T) {
	control := func(c Control) Definition {
		d := hardwareModule()
		c.ID, c.Label = "c", "C"
		if c.PhysicalType == "rotary-selector" {
			c.Min, c.Max, c.Step = floatPtr(1), floatPtr(4), floatPtr(1)
		}
		d.Controls = []Control{c}
		return d
	}
	port := func(p Port) Definition {
		d := hardwareModule()
		p.ID, p.Label, p.Direction = "p", "P", "in"
		d.Ports = []Port{p}
		return d
	}
	screens := func(r ...RectMm) Definition { d := hardwareModule(); d.Screens = &r; return d }
	screws := func(p ...PointMm) Definition { d := hardwareModule(); d.Screws = &p; return d }
	selector := func(start, end *float64) Definition {
		return control(Control{Kind: "switch", PhysicalType: "rotary-selector", StartDeg: start, EndDeg: end})
	}
	valid := map[string]Definition{
		"sideways toggle":      control(Control{Kind: "switch", Axis: "horizontal"}),
		"coloured toggle":      control(Control{Kind: "switch", Color: "#1f5fbf"}),
		"coloured slide":       control(Control{Kind: "switch", PhysicalType: "slide", Color: "#1F5FBF"}),
		"coloured fader":       control(Control{Kind: "fader", Color: "#f0efe9"}),
		"coloured jack":        port(Port{Color: "#c8232c"}),
		"selector with angles": selector(floatPtr(-60), floatPtr(0)),
		"joystick":             control(Control{Kind: "joystick", DiameterMM: 12, Default: "up left"}),
		"knob look":            control(Control{Kind: "knob", Color: "#c8232c", CapFinish: "plastic", BodyColor: "#141517", BodyFinish: "metal"}),
		"encoder look":         control(Control{Kind: "encoder", BodyFinish: "metal"}),
		"tilted toggle":        control(Control{Kind: "switch", AngleDeg: -45}),
		"tilted wide fader":    control(Control{Kind: "fader", AngleDeg: 45, CapWidthMM: 9, CapLengthMM: 3}),
		"screens":              screens(RectMm{X: 1, Y: 2, Width: 19.32, Height: 10}),
		"no screens":           screens(),
		"screws on one side":   screws(PointMm{X: 7.5, Y: 3}, PointMm{X: 7.5, Y: 125.5}),
		"no screws":            screws(),
	}
	for name, d := range valid {
		if err := ValidateDefinition(d); err != nil {
			t.Errorf("%s should validate: %v", name, err)
		}
	}
	invalid := map[string]Definition{
		"sideways selector":       control(Control{Kind: "switch", PhysicalType: "rotary-selector", Axis: "horizontal"}),
		"tilted and sideways":     control(Control{Kind: "switch", Axis: "horizontal", AngleDeg: 45}),
		"tilted knob":             control(Control{Kind: "knob", AngleDeg: 45}),
		"past half a turn":        control(Control{Kind: "fader", AngleDeg: 270}),
		"cap on a toggle":         control(Control{Kind: "switch", CapWidthMM: 5}),
		"negative cap":            control(Control{Kind: "fader", CapLengthMM: -1}),
		"sideways button":         control(Control{Kind: "button", Axis: "horizontal"}),
		"travel on a toggle":      control(Control{Kind: "switch", Axis: "horizontal", TravelMM: 5}),
		"coloured touchpad":       control(Control{Kind: "button", PhysicalType: "touchpad", Color: "#1f5fbf"}),
		"metal lever":             control(Control{Kind: "switch", CapFinish: "metal"}),
		"body colour on a fader":  control(Control{Kind: "fader", BodyColor: "#141517"}),
		"unknown finish":          control(Control{Kind: "knob", BodyFinish: "wood"}),
		"named colour":            control(Control{Kind: "switch", Color: "blue"}),
		"short colour":            port(Port{Color: "#fff"}),
		"coloured contact":        port(Port{PhysicalType: "contact", Color: "#c8232c"}),
		"one angle":               selector(floatPtr(-60), nil),
		"angles backwards":        selector(floatPtr(60), floatPtr(-60)),
		"a full circle":           selector(floatPtr(0), floatPtr(360)),
		"angles on a knob":        control(Control{Kind: "knob", StartDeg: floatPtr(-60), EndDeg: floatPtr(60)}),
		"joystick with a range":   control(Control{Kind: "joystick", Min: floatPtr(0), Max: floatPtr(1)}),
		"joystick physical type":  control(Control{Kind: "joystick", PhysicalType: "toggle"}),
		"screen past the edge":    screens(RectMm{X: 10, Y: 2, Width: 11, Height: 10}),
		"screen without a height": screens(RectMm{X: 1, Y: 2, Width: 5}),
		"screw off the panel":     screws(PointMm{X: 21, Y: 3}),
	}
	for name, d := range invalid {
		if err := ValidateDefinition(d); err == nil {
			t.Errorf("%s should be rejected", name)
		}
	}
}
