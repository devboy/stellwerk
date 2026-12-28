package data

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"slices"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/project"
)

// What a jack of a shipped module or device can be said to carry, alone or beside others, as in "clock / MIDI". Somebody who
// adds a module of their own may write what they like; here a new word is added on purpose.
var signals = []string{
	"audio", "CV", "pitch CV", "pitch", "gate", "trigger", "clock", "sync", "DIN sync", "reset", "noise", "footswitch",
	"MIDI", "USB", "I2C", "patch link", "ground",
}

// A field that nothing reads is a fact that is lost, mostly by a slip of its name.
func TestDefinitionsSayOnlyWhatIsRead(t *testing.T) {
	for pattern, entry := range map[string]func() any{
		"library/*/*/module.json": func() any { return new(project.Definition) },
		"gear/*/*/gear.json":      func() any { return new(gear.Gear) },
	} {
		names, err := fs.Glob(files, pattern)
		if err != nil || len(names) == 0 {
			t.Fatal("no definitions", pattern, err)
		}
		for _, name := range names {
			content, err := files.ReadFile(name)
			if err != nil {
				t.Fatal(err)
			}
			decoder := json.NewDecoder(bytes.NewReader(content))
			decoder.DisallowUnknownFields()
			if err := decoder.Decode(entry()); err != nil {
				t.Errorf("data/%s: %v", name, err)
			}
		}
	}
}

func TestEverySignalIsOneThatIsKnown(t *testing.T) {
	modules, err := Library()
	if err != nil {
		t.Fatal(err)
	}
	devices, err := Gear()
	if err != nil {
		t.Fatal(err)
	}
	check := func(id string, ports []project.Port) {
		for _, port := range ports {
			if port.Signal == "" {
				continue
			}
			for part := range strings.SplitSeq(port.Signal, "/") {
				if !slices.Contains(signals, strings.TrimSpace(part)) {
					t.Errorf("%s, port %s: unknown signal %q", id, port.ID, port.Signal)
				}
			}
		}
	}
	for _, module := range modules {
		check(module.ID, module.Ports)
	}
	for _, device := range devices {
		for _, face := range []*gear.GearFace{&device.Top, &device.Back, device.Front, device.Left, device.Right} {
			if face != nil {
				check(device.ID, face.Ports)
			}
		}
	}
}
