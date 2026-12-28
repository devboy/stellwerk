package desk

import (
	"errors"
	"fmt"
	"testing"
)

func studio(kind string, place *Place, off bool) []DeskOp {
	return []DeskOp{{Studio: &StudioThing{Kind: kind, Place: place, Off: off}}}
}

func TestStudioThingsAreMovedTakenOffAndTakenBackInOrder(t *testing.T) {
	alone := Empty("on-rack")
	alone.Things = []Thing{{ID: "rack", Rack: "rack"}}
	moved, undoMove, err := alone.Apply(studio(Plant, &Place{X: -30, Z: 2}, false))
	if err != nil {
		t.Fatal(err)
	}
	if moved.Bare() || moved.Format != FormatStudio {
		t.Fatalf("a desk that says where the plant stands is kept, as a newer one: %+v", moved)
	}
	off, undoOff, err := moved.Apply(studio(Lamp, nil, true))
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "in the order of their kinds", off.Studio,
		[]StudioThing{{Kind: Lamp, Off: true}, {Kind: Plant, Place: &Place{X: -30, Z: 2}}})
	again, _, err := off.Apply(undoOff)
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "the lamp is back", again, moved)
	first, _, err := again.Apply(undoMove)
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "nothing is said, as before", first, alone)
}

func TestStudioThingsThatCannotBe(t *testing.T) {
	d := Empty("on-rack")
	for name, ops := range map[string][]DeskOp{
		"the holder, which is fixed": studio("holder", &Place{}, false),
		"an unknown one":             studio("piano", nil, true),
		"off and somewhere":          studio(Lamp, &Place{}, true),
		"beyond the desk":            studio(Lamp, &Place{X: maxSteps + 1}, false),
	} {
		if _, _, err := d.Apply(ops); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
}

func TestADeskFromBeforeReadsAndANewerOneSaysSo(t *testing.T) {
	old, err := Decode([]byte(`{"format":1,"id":"d","things":[],"cables":[]}`))
	if err != nil || old.Studio != nil {
		t.Fatalf("%+v, %v", old, err)
	}
	if _, err := Decode(fmt.Appendf(nil, `{"format":%d,"id":"d","things":[],"cables":[]}`, Format+1)); !errors.Is(err, ErrNewer) {
		t.Fatalf("%v", err)
	}
}

func TestAMovedHolderIsPassedOver(t *testing.T) {
	d, err := Decode([]byte(`{"format":2,"id":"d","things":[],"cables":[],"studio":[{"kind":"holder","place":{"x":1,"z":2}}]}`))
	if err != nil || d.Studio != nil {
		t.Fatalf("%+v %v", d.Studio, err)
	}
}

func TestWhereTheCableHolderIs(t *testing.T) {
	alone := Empty("on-rack")
	right, undo, err := alone.Apply([]DeskOp{{Holder: &Holder{Right: true}}})
	if err != nil || right.Format != formatHolder || right.Bare() {
		t.Fatalf("%+v %v", right, err)
	}
	back, _, err := right.Apply(undo)
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "where it always is, nothing is written", back, alone)
	if _, _, err := alone.Apply([]DeskOp{{Holder: &Holder{Right: true, Stand: &Place{}}}}); err == nil {
		t.Fatal("it cannot hang and stand")
	}
}
