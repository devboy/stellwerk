package data

import (
	"regexp"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

var namedPlug = regexp.MustCompile(`(?i)\b(hdmi|usb|xlr|toslink)`)

// bigMIDI is wider than any 3.5 mm jack: a MIDI jack of this size is a DIN socket.
const bigMIDI = 12

// A port's socket alone says what is drawn there, which plug a cable ends in and what it goes into. So a jack that is
// named or sized as something else than a 3.5 mm jack says its socket.
func TestEveryJackOfAnotherPlugSaysItsSocket(t *testing.T) {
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
			if p.Socket == "" && (namedPlug.MatchString(p.ID+" "+p.Label) || p.MIDI() && p.DiameterMM >= bigMIDI) {
				t.Errorf("%s, port %s (%q, %v mm) has no socket", d.ID, p.ID, p.Label, p.DiameterMM)
			}
		}
	}
}
