package desk

import (
	"slices"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

func tagged(id, label string, cables ...string) DeskOp {
	return DeskOp{Tag: &PutTag{Tag: project.Path{ID: id, Label: label, Color: "#83bbff", ConnectionIDs: cables}}}
}

// wired is a rack and a device with two cables between them.
func wired(t *testing.T) Desk {
	t.Helper()
	d, _, err := Empty("d").Apply([]DeskOp{
		rack("left", "real"), {Put: &PutThing{Thing: Thing{ID: "ot", Gear: "elektron/octatrack-mkii"}}},
		cable("a", DeskEnd{Thing: "left", Instance: "fx", Port: "out"}, DeskEnd{Thing: "ot", Port: "inputA"}),
		cable("b", DeskEnd{Thing: "ot", Port: "mainLeft"}, DeskEnd{Thing: Speakers, Port: "left"}),
	})
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestADeskAsksForANewerReaderOnlyWhileItHasTags(t *testing.T) {
	before := wired(t)
	marked, back, err := before.Apply([]DeskOp{tagged("bass", "Bass", "a")})
	if err != nil || before.Format != FormatPlain || marked.Format != formatTags {
		t.Fatalf("%d, %d, %v", before.Format, marked.Format, err)
	}
	read, err := Decode([]byte(asJSON(t, marked)))
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "read again", read, marked)
	again, _, err := read.Apply(back)
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "without its tags it is as an older Stellwerk wrote it", again, before)
}

func TestAThingComesBackWithTheTagsOfItsCables(t *testing.T) {
	marked, _, err := wired(t).Apply([]DeskOp{tagged("bass", "Bass", "a", "b"), tagged("gate", "Gate", "a")})
	if err != nil {
		t.Fatal(err)
	}
	away, back, err := marked.Apply([]DeskOp{{TakeAway: &TakeAway{"ot"}}})
	if err != nil || len(away.Cables) != 0 || len(away.Tags) != 2 || !away.Bare() {
		t.Fatalf("tags stay, as those of a rack do, but are no reason to keep a desk: %+v, %v", away, err)
	}
	again, _, err := away.Apply(back)
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "back again", again, marked)
	made, _, err := Empty("d").Apply(marked.build())
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "made anew", made, marked)
}

func TestTagsThatCannotBe(t *testing.T) {
	d := wired(t)
	color := tagged("bass", "Bass", "a")
	color.Tag.Tag.Color = "red;"
	for says, op := range map[string]DeskOp{
		"on a cable that is not there": tagged("bass", "Bass", "gone"),
		"an id that is none":           tagged("Bass!", "Bass"),
		"a colour that is none":        color,
		"one that is not there":        {DropTag: &DropTag{"gone"}},
		"on a cable that names it without there being one": {Connect: &ConnectCable{Cable: DeskCable{ID: "c",
			From: DeskEnd{Thing: "ot", Port: "mainRight"}, To: DeskEnd{Thing: Speakers, Port: "right"}, Tags: []string{"bass"}}}},
	} {
		if _, _, err := d.Apply([]DeskOp{op}); err == nil {
			t.Errorf("%s: taken", says)
		}
	}
}

func TestATaggedDeskIsKeptWithWhatTakesItsTagsBack(t *testing.T) {
	marked, back, err := wired(t).Apply([]DeskOp{tagged("bass", "Bass", "a")})
	if err != nil {
		t.Fatal(err)
	}
	kept, err := DecodeKept([]byte(asJSON(t, Kept{Desk: marked, Change: "c", Back: back})))
	if err != nil || !slices.Equal(kept.Desk.Cables[0].Tags, []string{"bass"}) {
		t.Fatalf("%+v, %v", kept, err)
	}
	equal(t, "the way back", kept.Back, back)
}
