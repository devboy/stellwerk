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
	screens := func(r ...Display) Definition { d := hardwareModule(); d.Screens = &r; return d }
	screws := func(p ...PointMm) Definition { d := hardwareModule(); d.Screws = &p; return d }
	selector := func(start, end *float64) Definition {
		return control(Control{Kind: "switch", PhysicalType: "rotary-selector", StartDeg: start, EndDeg: end})
	}
	valid := map[string]Definition{
		"sideways toggle":        control(Control{Kind: "switch", Axis: "horizontal"}),
		"coloured toggle":        control(Control{Kind: "switch", Color: "#1f5fbf"}),
		"coloured slide":         control(Control{Kind: "switch", PhysicalType: "slide", Color: "#1F5FBF"}),
		"coloured fader":         control(Control{Kind: "fader", Color: "#f0efe9"}),
		"coloured jack":          port(Port{Color: "#c8232c"}),
		"jack with a sleeve":     port(Port{Nut: "hex", SleeveColor: "#141416"}),
		"selector with angles":   selector(floatPtr(-60), floatPtr(0)),
		"knob with angles":       control(Control{Kind: "knob", StartDeg: floatPtr(30), EndDeg: floatPtr(330)}),
		"turned toggle nut":      control(Control{Kind: "switch", TurnDeg: 48}),
		"bayonet socket":         port(Port{Socket: "bnc", DiameterMM: 14}),
		"toggle with a dark nut": control(Control{Kind: "switch", NutColor: "#141416"}),
		"joystick":               control(Control{Kind: "joystick", DiameterMM: 12, Default: "up left"}),
		"knob look":              control(Control{Kind: "knob", Color: "#c8232c", CapFinish: "plastic", BodyColor: "#141517", BodyFinish: "metal"}),
		"encoder look":           control(Control{Kind: "encoder", BodyFinish: "metal"}),
		"tilted toggle":          control(Control{Kind: "switch", AngleDeg: -45}),
		"tilted wide fader":      control(Control{Kind: "fader", AngleDeg: 45, CapWidthMM: 9, CapLengthMM: 3}),
		"numbered dial":          control(Control{Kind: "knob", Skirt: &Skirt{Color: "#dfe0e1", Ink: "#17181a", Knob: 0.6}}),
		"notched on a flange":    control(Control{Kind: "encoder", Grip: "notched", Skirt: &Skirt{Color: "#1d1d1f", Knob: 0.8}}),
		"dotted flange":          control(Control{Kind: "knob", Skirt: &Skirt{Color: "#6a6c6e", Dot: "#f4f3ee", Knob: 0.8}}),
		"rocker":                 control(Control{Kind: "switch", Axis: "horizontal", Keycap: &Keycap{WidthMM: 18, HeightMM: 11}}),
		"bar knob":               control(Control{Kind: "switch", PhysicalType: "rotary-selector", Grip: "bar"}),
		"lit fader cap":          control(Control{Kind: "fader", Grip: "lit", MarkColor: "#b9bbc1"}),
		"tinted glass":           screens(Display{X: 1, Y: 2, Width: 5, Height: 5, Color: "#3a1a2a"}),
		"black nut":              port(Port{Nut: "hex", NutColor: "#141416"}),
		"clear key":              control(Control{Kind: "button", CapFinish: "clear", Color: "#e04030"}),
		"clear knob":             control(Control{Kind: "encoder", CapFinish: "clear"}),
		"arrow key":              control(Control{Kind: "button", Keycap: &Keycap{WidthMM: 9, HeightMM: 9, Point: "left"}}),
		"bar pointer":            control(Control{Kind: "knob", Mark: "bar", Skirt: &Skirt{Color: "#3a3c40", Knob: 0.8}}),
		"two dots":               control(Control{Kind: "knob", Mark: "pip", Grip: "scalloped", Skirt: &Skirt{Color: "#141416", Dot: "#ffffff", Knob: 0.76}}),
		"quarter inch jack":      port(Port{Socket: "6.35", DiameterMM: 14, Nut: "hex", NutColor: "#141416"}),
		"flat pad":               control(Control{Kind: "button", PhysicalType: "touchpad", Keycap: &Keycap{WidthMM: 20, HeightMM: 60, Flat: true}}),
		"long touch strip":       control(Control{Kind: "button", PhysicalType: "touchpad", Keycap: &Keycap{WidthMM: 13, HeightMM: 172, Flat: true}}),
		"signed ribbed skirt":    control(Control{Kind: "knob", Grip: "keyed", Skirt: &Skirt{Color: "#1d4f86", Knob: 0.55, Dot: "#ffffff", Sign: "triangle", Ribs: 12}}),
		"slotted nut":            port(Port{Nut: "slotted"}),
		"pin":                    port(Port{Socket: "pin", DiameterMM: 3.2}),
		"coloured pin":           port(Port{Socket: "pin", Color: "#c8232c"}),
		"round nut":              port(Port{Nut: "round"}),
		"din ring":               port(Port{Socket: "din-ring", Color: "#17181a", DiameterMM: 15}),
		"lobed on clear skirt":   control(Control{Kind: "knob", Grip: "lobed", Skirt: &Skirt{Color: "#9aa0a6", Knob: 0.8, Finish: "clear"}}),
		"slot trimmer":           control(Control{Kind: "knob", DiameterMM: 4, Drive: "slot"}),
		"round toggle nut":       control(Control{Kind: "switch", Nut: "round"}),
		"stick joystick":         control(Control{Kind: "joystick", DiameterMM: 30, Grip: "stick"}),
		"ridged skirt":           control(Control{Kind: "switch", PhysicalType: "rotary-selector", Mark: "ridge", Skirt: &Skirt{Color: "#141416", Knob: 0.45}}),
		"rounded fader cap":      control(Control{Kind: "fader", Grip: "rounded"}),
		"footswitch":             control(Control{Kind: "button", DiameterMM: 10, RiseMM: 14}),
		"flat wheel":             control(Control{Kind: "encoder", DiameterMM: 32, RiseMM: 9}),
		"high rocker":            control(Control{Kind: "switch", RiseMM: 5, Keycap: &Keycap{WidthMM: 18, HeightMM: 11}}),
		"screens":                screens(Display{X: 1, Y: 2, Width: 19.32, Height: 10}),
		"no screens":             screens(),
		"screws on one side":     screws(PointMm{X: 7.5, Y: 3}, PointMm{X: 7.5, Y: 125.5}),
		"no screws":              screws(),
	}
	faceplate := func(skirt *Skirt) Definition {
		d := control(Control{Kind: "knob", Skirt: skirt})
		d.Ports = port(Port{Nut: "hex"}).Ports
		d.DefaultVariant, d.Variants = "dark", []Variant{{ID: "dark", Name: "Dark",
			Ports:    map[string]PortLook{"p": {SleeveColor: "#c8232c"}},
			Controls: map[string]ControlLook{"c": {Skirt: &SkirtLook{Color: "#101010"}}},
		}}
		return d
	}
	own := faceplate(&Skirt{Color: "#dfe0e1", Knob: 0.8})
	shown := own.Shown("dark")
	if got := shown.Controls[0].Skirt; got.Color != "#101010" || got.Knob != 0.8 || own.Controls[0].Skirt.Color != "#dfe0e1" || shown.Ports[0].SleeveColor != "#c8232c" {
		t.Errorf("a faceplate recolours its own copy: %+v %+v", got, shown.Ports[0])
	}
	valid["recoloured faceplate"] = own
	headed := hardwareModule()
	headed.ScrewHeads, headed.ScrewColor = []ScrewHead{{X: 10, Y: 40, DiameterMM: 7}, {X: 10, Y: 60, DiameterMM: 4, Drive: "hex"}}, "#141416"
	valid["screw heads"] = headed
	for name, d := range valid {
		if err := ValidateDefinition(d); err != nil {
			t.Errorf("%s should validate: %v", name, err)
		}
	}
	invalid := map[string]Definition{
		"pin with a nut":           port(Port{Socket: "pin", Nut: "hex"}),
		"pin with a sleeve":        port(Port{Socket: "pin", SleeveColor: "#141416"}),
		"MIDI type on a pin":       port(Port{Socket: "pin", Signal: "MIDI", MidiType: "A"}),
		"sideways selector":        control(Control{Kind: "switch", PhysicalType: "rotary-selector", Axis: "horizontal"}),
		"ridge without a skirt":    control(Control{Kind: "knob", Mark: "ridge"}),
		"stick on a knob":          control(Control{Kind: "knob", Grip: "stick"}),
		"grip on a trimmer":        control(Control{Kind: "knob", Drive: "slot", Grip: "smooth"}),
		"round nut on a rocker":    control(Control{Kind: "switch", Nut: "round", Keycap: &Keycap{WidthMM: 18, HeightMM: 11}}),
		"screws on a din ring":     port(Port{Socket: "din-ring", NutColor: "#141416"}),
		"tilted and sideways":      control(Control{Kind: "switch", Axis: "horizontal", AngleDeg: 45}),
		"tilted knob":              control(Control{Kind: "knob", AngleDeg: 45}),
		"past half a turn":         control(Control{Kind: "fader", AngleDeg: 270}),
		"cap on a toggle":          control(Control{Kind: "switch", CapWidthMM: 5}),
		"negative cap":             control(Control{Kind: "fader", CapLengthMM: -1}),
		"sideways button":          control(Control{Kind: "button", Axis: "horizontal"}),
		"travel on a toggle":       control(Control{Kind: "switch", Axis: "horizontal", TravelMM: 5}),
		"coloured touchpad":        control(Control{Kind: "button", PhysicalType: "touchpad", Color: "#1f5fbf"}),
		"metal lever":              control(Control{Kind: "switch", CapFinish: "metal"}),
		"body colour on a fader":   control(Control{Kind: "fader", BodyColor: "#141517"}),
		"unknown finish":           control(Control{Kind: "knob", BodyFinish: "wood"}),
		"named colour":             control(Control{Kind: "switch", Color: "blue"}),
		"short colour":             port(Port{Color: "#fff"}),
		"contact port":             port(Port{PhysicalType: "contact"}),
		"sleeve on a socket":       port(Port{Socket: "din", SleeveColor: "#141416"}),
		"one angle":                selector(floatPtr(-60), nil),
		"angles backwards":         selector(floatPtr(60), floatPtr(-60)),
		"a full circle":            selector(floatPtr(0), floatPtr(360)),
		"angles on an encoder":     control(Control{Kind: "encoder", StartDeg: floatPtr(-60), EndDeg: floatPtr(60)}),
		"a nut on a knob":          control(Control{Kind: "knob", NutColor: "#141416"}),
		"a turned nut on a knob":   control(Control{Kind: "knob", TurnDeg: 30}),
		"joystick with a range":    control(Control{Kind: "joystick", Min: floatPtr(0), Max: floatPtr(1)}),
		"joystick physical type":   control(Control{Kind: "joystick", PhysicalType: "toggle"}),
		"a dot on a still dial":    control(Control{Kind: "knob", Skirt: &Skirt{Color: "#dfe0e1", Ink: "#17181a", Dot: "#f4f3ee", Knob: 0.6}}),
		"a knob wider than skirt":  control(Control{Kind: "knob", Skirt: &Skirt{Color: "#dfe0e1", Knob: 1.2}}),
		"rocker on a knob":         control(Control{Kind: "knob", Keycap: &Keycap{WidthMM: 18, HeightMM: 11}}),
		"lit knob":                 control(Control{Kind: "knob", Grip: "lit"}),
		"bar fader":                control(Control{Kind: "fader", Grip: "bar"}),
		"a skirt from a faceplate": faceplate(nil),
		"unknown socket":           port(Port{Socket: "usb"}),
		"flat button":              control(Control{Kind: "button", Keycap: &Keycap{WidthMM: 9, HeightMM: 9, Flat: true}}),
		"sign without a colour":    control(Control{Kind: "knob", Skirt: &Skirt{Color: "#101010", Knob: 0.5, Sign: "triangle"}}),
		"clear body":               control(Control{Kind: "knob", BodyFinish: "clear"}),
		"arrow on a switch":        control(Control{Kind: "switch", Keycap: &Keycap{WidthMM: 9, HeightMM: 9, Point: "left"}}),
		"arrow up":                 control(Control{Kind: "button", Keycap: &Keycap{WidthMM: 9, HeightMM: 9, Point: "up"}}),
		"a knob in its panel":      control(Control{Kind: "knob", RiseMM: 2}),
		"a key as long as a strip": control(Control{Kind: "button", Keycap: &Keycap{WidthMM: 13, HeightMM: 172}}),
		"a rising touchpad":        control(Control{Kind: "button", PhysicalType: "touchpad", RiseMM: 4}),
		"a rising fader":           control(Control{Kind: "fader", RiseMM: 9}),
		"a rising screw":           control(Control{Kind: "knob", Drive: "slot", RiseMM: 9}),
		"a key without end":        control(Control{Kind: "button", RiseMM: 200}),
		"screen past the edge":     screens(Display{X: 10, Y: 2, Width: 11, Height: 10}),
		"screen without a height":  screens(Display{X: 1, Y: 2, Width: 5}),
		"head without a size":      func() Definition { d := hardwareModule(); d.ScrewHeads = []ScrewHead{{X: 10, Y: 40}}; return d }(),
		"socket of no known kind": func() Definition {
			d := hardwareModule()
			d.Sockets = []PanelSocket{{X: 10, Y: 40, WidthMM: 12}}
			return d
		}(),
		"screw off the panel": screws(PointMm{X: 21, Y: 3}),
	}
	for name, d := range invalid {
		if err := ValidateDefinition(d); err == nil {
			t.Errorf("%s should be rejected", name)
		}
	}
}
