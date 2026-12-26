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
		"a front higher than the back":  func(g *gear.Gear) { g.Body.FrontHeightMM = g.Body.HeightMM + 1 },
		"a body larger than the device": func(g *gear.Gear) { g.Size.WidthMM = 300 },
		"a jack beside the back":        func(g *gear.Gear) { g.Back.Ports[0].YMM = 50 },
		"a jack on two sides":           func(g *gear.Gear) { g.Top.Ports = g.Back.Ports[:1] },
		"a socket there is none of":     func(g *gear.Gear) { g.Back.Ports[0].Socket = "scart" },
		"a field larger than its side": func(g *gear.Gear) {
			g.Body.Recess = &gear.GearRecess{Sides: []gear.RecessSide{gear.RecessFront}, MarginMM: 22, DepthMM: 2}
		},
		"a field on the bottom": func(g *gear.Gear) {
			g.Body.Recess = &gear.GearRecess{Sides: []gear.RecessSide{"bottom"}, MarginMM: 8, DepthMM: 2}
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
