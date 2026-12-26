package data

import "testing"

func TestTheGearHoldsTogether(t *testing.T) {
	devices, err := Gear()
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range devices {
		if err := g.Validate(); err != nil {
			t.Error(err)
		}
	}
}
