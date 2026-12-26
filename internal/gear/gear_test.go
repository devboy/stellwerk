package gear_test

import (
	"slices"
	"testing"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/project"
)

func octatrack(t *testing.T) gear.Gear {
	t.Helper()
	devices, err := data.Gear()
	if err != nil {
		t.Fatal(err)
	}
	at := slices.IndexFunc(devices, func(g gear.Gear) bool { return g.ID == "elektron/octatrack-mkii" })
	if at < 0 {
		t.Fatal("there is no Octatrack")
	}
	return devices[at]
}

func TestTheJacksOfTheOctatrackFromLeftToRightAsSeenFromBehind(t *testing.T) {
	ports := slices.Clone(octatrack(t).Back.Ports)
	slices.SortStableFunc(ports, func(a, b project.Port) int { return int(a.XMM*10) - int(b.XMM*10) })
	got := []string{}
	for _, p := range ports {
		got = append(got, p.ID)
	}
	want := []string{"usb", "midiThru", "midiOut", "midiIn", "inputC", "inputD", "inputA", "inputB", "cueLeft", "cueRight", "mainLeft", "mainRight", "headphones"}
	if !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestADeviceThatCannotBeIsRefused(t *testing.T) {
	for says, change := range map[string]func(*gear.Gear){
		"no source":                     func(g *gear.Gear) { g.Sources = nil },
		"a body without depth":          func(g *gear.Gear) { g.Body.DepthMM = 0 },
		"a front out of its size":       func(g *gear.Gear) { g.Body.FrontHeightMM = g.Size.HeightMM + 1 },
		"a body larger than the device": func(g *gear.Gear) { g.Size.WidthMM = 300 },
		"a jack beside the back":        func(g *gear.Gear) { g.Back.Ports[0].YMM = 50 },
		"a jack on two sides":           func(g *gear.Gear) { g.Top.Ports = g.Back.Ports[:1] },
		"a socket there is none of":     func(g *gear.Gear) { g.Back.Ports[0].Socket = "scart" },
		"a field larger than its side": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{{Side: gear.RecessFront, MarginsMM: rim(30), DepthMM: 2}}
		},
		"a field on the bottom": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{{Side: "bottom", MarginsMM: rim(8), DepthMM: 2}}
		},
		"two fields that overlap": func(g *gear.Gear) {
			field := gear.GearRecess{Side: gear.RecessTop, MarginsMM: rim(8), DepthMM: 2}
			g.Body.Recesses = []gear.GearRecess{field, field}
		},
		"two fields with no case between them": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{
				{Side: gear.RecessTop, MarginsMM: gear.RecessMargins{Top: 100}, DepthMM: 2},
				{Side: gear.RecessTop, MarginsMM: gear.RecessMargins{Bottom: g.Body.DepthMM - 99.5}, DepthMM: 2},
			}
		},
		"a field through the floor": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{{Side: gear.RecessTop, MarginsMM: rim(8), DepthMM: g.Body.HeightMM}}
		},
		"a field without a rim": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{{Side: gear.RecessTop, DepthMM: 2}}
		},
		"round corners on a field that runs out": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{{Side: gear.RecessTop, MarginsMM: cheeks, DepthMM: 2, CornerMM: 3}}
		},
		"round corners beside a field that runs out": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{
				{Side: gear.RecessTop, MarginsMM: cheeks, DepthMM: 2},
				{Side: gear.RecessFront, MarginsMM: rim(8), DepthMM: 2, CornerMM: 3},
			}
		},
		"a field in what another one took away": func(g *gear.Gear) {
			g.Body.Recesses = []gear.GearRecess{
				{Side: gear.RecessTop, MarginsMM: cheeks, DepthMM: 12},
				{Side: gear.RecessFront, MarginsMM: rim(8), DepthMM: 2},
			}
		},
		"a keyboard on the back": func(g *gear.Gear) { g.Back.Keyboard = keyboard(1) },
		"keys that hang out of its size": func(g *gear.Gear) {
			g.Top.Keyboard = keyboard(g.Body.DepthMM - 30)
			g.Size.DepthMM = g.Body.DepthMM
		},
		"a paint that is no colour": func(g *gear.Gear) { g.Body.Color = "grey" },
		"a pad without a size":      func(g *gear.Gear) { g.Top.Controls[8].Grip, g.Top.Controls[8].Keycap = "pad", nil },
	} {
		g := octatrack(t)
		change(&g)
		if g.Validate() == nil {
			t.Errorf("%s was taken", says)
		}
	}
}

// rim is a margin all round, cheeks one on the left and the right only.
func rim(mm float64) gear.RecessMargins {
	return gear.RecessMargins{Top: mm, Right: mm, Bottom: mm, Left: mm}
}

var cheeks = gear.RecessMargins{Left: 20, Right: 20}

// keyboard is an octave this far below the upper edge.
func keyboard(y float64) *project.Keyboard {
	return &project.Keyboard{First: "C", Keys: 13, X: 20, Y: y, WidthMM: 80, WhiteMM: 40, BlackMM: 25}
}

func TestAPanelMayLieBetweenCheeksAndRiseToTheFront(t *testing.T) {
	g := octatrack(t)
	g.Body.Recesses = []gear.GearRecess{{Side: gear.RecessTop, MarginsMM: cheeks, DepthMM: 7}}
	g.Body.FrontHeightMM = g.Body.HeightMM + 1
	if err := g.Validate(); err != nil {
		t.Error(err)
	}
	g.Left = &gear.GearFace{Finish: "silver", Ports: []project.Port{}, Controls: []project.Control{}}
	if got := g.Face(gear.Left).PanelHeightMM; got != g.Body.FrontHeightMM {
		t.Errorf("a side wall is %g high, not as high as its front", got)
	}
}

func TestAKeyWellMayLieDeepBesideAStripOfSockets(t *testing.T) {
	g := octatrack(t)
	g.Body.Recesses = []gear.GearRecess{
		{Side: gear.RecessTop, MarginsMM: gear.RecessMargins{Top: 90}, DepthMM: 28},
		{Side: gear.RecessTop, MarginsMM: gear.RecessMargins{Bottom: g.Body.DepthMM - 30}, DepthMM: 6},
		{Side: gear.RecessFront, MarginsMM: gear.RecessMargins{Top: 32, Right: 8, Bottom: 6, Left: 8}, DepthMM: 2},
	}
	if err := g.Validate(); err != nil {
		t.Error(err)
	}
}

func TestASideWallIsAsWideAsTheDeviceIsDeep(t *testing.T) {
	g := octatrack(t)
	jack := g.Back.Ports[0]
	jack.ID, jack.XMM = "extra", g.Body.DepthMM-10
	g.Left = &gear.GearFace{Finish: "silver", Ports: []project.Port{jack}, Controls: []project.Control{}}
	if err := g.Validate(); err != nil || !slices.Contains(g.Sides(), gear.Left) || slices.Contains(g.Sides(), gear.Right) {
		t.Fatalf("%v, %v", err, g.Sides())
	}
	g.Left.Ports[0].XMM = g.Body.DepthMM + 10
	if g.Validate() == nil {
		t.Error("a jack beside the wall was taken")
	}
}

func TestOnlyWhatAControlCanTakeIsAValue(t *testing.T) {
	g := octatrack(t)
	if err := g.ValidateValues(map[string]any{"crossfader": 64.0, "power": "on"}); err != nil {
		t.Error(err)
	}
	for _, values := range []map[string]any{{"crossfader": 128.0}, {"power": "standby"}, {"nothing": 1.0}} {
		if g.ValidateValues(values) == nil {
			t.Errorf("%v was taken", values)
		}
	}
}
