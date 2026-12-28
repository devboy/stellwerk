package desk

import (
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"
)

// steps are changes one after another, with the desk after each. A client that makes changes before they are kept
// reads the same file, so that both make the same of them.
type steps struct {
	Desk  string `json:"desk"`
	Steps []struct {
		Says string   `json:"says"`
		Ops  []DeskOp `json:"ops"`
		Desk Desk     `json:"desk"`
		Back []DeskOp `json:"back"`
	} `json:"steps"`
}

func readSteps(t *testing.T) steps {
	t.Helper()
	data, err := os.ReadFile("testdata/steps.json")
	if err != nil {
		t.Fatal(err)
	}
	var s steps
	if err := json.Unmarshal(data, &s); err != nil {
		t.Fatal(err)
	}
	return s
}

func asJSON(t *testing.T, value any) string {
	t.Helper()
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func equal(t *testing.T, says string, got, want any) {
	t.Helper()
	if a, b := asJSON(t, got), asJSON(t, want); a != b {
		t.Errorf("%s: got %s\nwant %s", says, a, b)
	}
}

func TestEveryStepAndTheWayBack(t *testing.T) {
	s := readSteps(t)
	now := Empty(s.Desk)
	used := map[int]bool{}
	for _, step := range s.Steps {
		next, back, err := now.Apply(step.Ops)
		if err != nil {
			t.Fatalf("%s: %v", step.Says, err)
		}
		equal(t, step.Says, next, step.Desk)
		equal(t, step.Says+", back", back, step.Back)
		before, forward, err := next.Apply(back)
		if err != nil {
			t.Fatalf("back from %s: %v", step.Says, err)
		}
		equal(t, "back from "+step.Says, before, now)
		again, _, err := before.Apply(forward)
		if err != nil {
			t.Fatalf("%s again: %v", step.Says, err)
		}
		equal(t, step.Says+" again", again, next)
		for _, op := range step.Ops {
			fields := reflect.ValueOf(op)
			for i := range fields.NumField() {
				if !fields.Field(i).IsNil() {
					used[i] = true
				}
			}
		}
		now = next
	}
	if all := reflect.TypeFor[DeskOp]().NumField(); len(used) != all {
		t.Errorf("the steps use %d of %d operations", len(used), all)
	}
}

func rack(id, version string) DeskOp {
	return DeskOp{Put: &PutThing{Thing: Thing{ID: id, Rack: version}}}
}

func cable(id string, from, to DeskEnd) DeskOp {
	return DeskOp{Connect: &ConnectCable{Cable: DeskCable{ID: id, From: from, To: to}}}
}

func TestWhatADeskRefuses(t *testing.T) {
	desk, _, err := Empty("d").Apply([]DeskOp{
		rack("left", "real"), {Put: &PutThing{Thing: Thing{ID: "ot", Gear: "elektron/octatrack-mkii"}}},
		cable("c1", DeskEnd{Thing: "left", Instance: "fx", Port: "out"}, DeskEnd{Thing: "ot", Port: "inputA"}),
	})
	if err != nil {
		t.Fatal(err)
	}
	jack := DeskEnd{Thing: "ot", Port: "inputB"}
	many := []DeskOp{}
	for i := range MaxRacks {
		id := string(rune('a' + i))
		many = append(many, rack("t"+id, "v"+id))
	}
	for says, ops := range map[string][]DeskOp{
		"no operation":                       {{}},
		"two at once":                        {{Swap: &SwapRack{"left", "other"}, TakeAway: &TakeAway{"ot"}}},
		"a rack twice":                       {rack("right", "real")},
		"a name twice":                       {rack("ot", "other")},
		"the name of the speakers":           {rack(Speakers, "other")},
		"neither rack nor gear":              {{Put: &PutThing{Thing: Thing{ID: "x"}}}},
		"too many racks":                     many,
		"a turn between the steps":           {{Place: &PlaceThing{"ot", Place{Turn: 24}}}},
		"a place out of reach":               {{Place: &PlaceThing{"ot", Place{X: 401}}}},
		"values of a rack":                   {{Set: &SetValues{Thing: "left", Values: map[string]any{"a": 1.0}}}},
		"a value set and forgotten":          {{Set: &SetValues{Thing: "ot", Values: map[string]any{"a": 1.0}, Forget: []string{"a"}}}},
		"a value that is a list":             {{Set: &SetValues{Thing: "ot", Values: map[string]any{"a": []any{}}}}},
		"gear shown as another rack":         {{Swap: &SwapRack{"ot", "other"}}},
		"a thing that is not there":          {{TakeAway: &TakeAway{"gone"}}},
		"a cable that is not there":          {{Style: &StyleCable{Cable: "gone"}}},
		"a cable to nothing":                 {cable("c2", jack, DeskEnd{Thing: "gone", Port: "in"})},
		"a cable of a rack without module":   {cable("c2", jack, DeskEnd{Thing: "left", Port: "in"})},
		"a cable of gear with a module":      {cable("c2", jack, DeskEnd{Thing: "ot", Instance: "x", Port: "in"})},
		"a cable within a rack":              {cable("c2", DeskEnd{Thing: "left", Instance: "a", Port: "out"}, DeskEnd{Thing: "left", Instance: "b", Port: "in"})},
		"a cable from speaker to speaker":    {cable("c2", DeskEnd{Thing: Speakers, Port: "left"}, DeskEnd{Thing: Speakers, Port: "right"})},
		"a jack the speakers do not have":    {cable("c2", jack, DeskEnd{Thing: Speakers, Port: "sub"})},
		"a cable into its own beginning":     {cable("c2", jack, jack)},
		"the same cable from the other side": {cable("c2", DeskEnd{Thing: "ot", Port: "inputA"}, DeskEnd{Thing: "left", Instance: "fx", Port: "out"})},
		"a colour that is none":              {{Style: &StyleCable{Cable: "c1", Color: "red;"}}},
		"a step after a good one":            {{Swap: &SwapRack{"left", "other"}}, {TakeAway: &TakeAway{"gone"}}},
	} {
		next, back, err := desk.Apply(ops)
		if err == nil {
			t.Errorf("%s was taken", says)
		}
		if back != nil || !reflect.DeepEqual(next, desk) {
			t.Errorf("%s left something behind", says)
		}
	}
}

func TestADeskOfANewerStellwerkIsNotRead(t *testing.T) {
	good := asJSON(t, Kept{Desk: Empty("d"), Change: "c"})
	if _, err := DecodeKept([]byte(good)); err != nil {
		t.Fatal(err)
	}
	for _, change := range [][2]string{{`"format": 1`, `"format": 2`}, {`"things": []`, `"things": [], "lamp": {}`}, {`"cables": []`, `"cables": null`}} {
		if _, err := DecodeKept([]byte(strings.Replace(good, change[0], change[1], 1))); err == nil {
			t.Errorf("%s was read", change[1])
		}
	}
}

func TestADeskWithoutARackLosesItsCablesAndTheTagsOnlyThoseHave(t *testing.T) {
	word := func(id string) DeskTag { return DeskTag{ID: id, Label: id} }
	cable := func(id, from string, tags ...string) DeskCable {
		return DeskCable{ID: id, From: DeskEnd{Thing: from, Port: "out"}, To: DeskEnd{Thing: Speakers, Port: "left"}, Tags: tags}
	}
	d := Desk{Format: formatTags, ID: "d", Things: []Thing{{ID: "one", Rack: "low"}, {ID: "box", Gear: "maker/box"}},
		Cables: []DeskCable{cable("a", "one", "lows"), cable("b", "box")}, Tags: []DeskTag{word("lows")}}
	seen := d.Without(map[string]bool{"low": true, "high": false})
	if len(seen.Things) != 1 || len(seen.Cables) != 1 || len(seen.Tags) != 0 || seen.Format != FormatPlain {
		t.Errorf("%+v", seen)
	}
	if len(d.Things) != 2 || len(d.Cables) != 2 || len(d.Tags) != 1 {
		t.Errorf("the desk itself has changed: %+v", d)
	}
	d.Tags = append(d.Tags, word("on-none"))
	if seen = d.Without(map[string]bool{"low": true}); len(seen.Tags) != 1 || seen.Format != formatTags {
		t.Errorf("%+v", seen)
	}
}
