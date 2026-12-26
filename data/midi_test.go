package data

import (
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

// A jack is MIDI by its signal alone, so a jack that is named MIDI says what it carries, and spells MIDI one way.
func TestEveryJackNamedMIDISaysItsSignal(t *testing.T) {
	panels, err := Library()
	if err != nil {
		t.Fatal(err)
	}
	devices, err := Gear()
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range devices {
		for _, side := range []project.Definition{g.Face("top"), g.Face("back")} {
			panels = append(panels, side)
		}
	}
	for _, d := range panels {
		for _, p := range d.Ports {
			named := strings.Contains(strings.ToLower(p.ID+" "+p.Label), "midi")
			if strings.Contains(strings.ToLower(p.Signal), "midi") && !p.MIDI() || named && p.Signal == "" {
				t.Errorf("%s, port %s: signal %q", d.ID, p.ID, p.Signal)
			}
		}
	}
}
