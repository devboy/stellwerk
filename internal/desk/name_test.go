package desk

import (
	"io/fs"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

func renamed(name string) DeskOp { return DeskOp{Rename: &RenameDesk{name}} }

func TestADeskAsksForANewerReaderOnlyWhileItHasAName(t *testing.T) {
	before := wired(t)
	written := asJSON(t, before)
	named, back, err := before.Apply([]DeskOp{renamed("Studio")})
	if err != nil || before.Format != FormatPlain || named.Format != Format || named.Name != "Studio" {
		t.Fatalf("%d, %+v, %v", before.Format, named, err)
	}
	read, err := Decode([]byte(asJSON(t, named)))
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "read again", read, named)
	again, _, err := read.Apply(back)
	if err != nil {
		t.Fatal(err)
	}
	if asJSON(t, again) != written || again.Revision() != before.Revision() {
		t.Errorf("without its name it is not as an older Stellwerk wrote it: %s", asJSON(t, again))
	}
}

func TestADeskIsRenamedAndEveryNameIsTakenBack(t *testing.T) {
	now := wired(t)
	states, backs := []Desk{now}, [][]DeskOp{}
	for _, name := range []string{"Studio", "Live set", ""} {
		next, back, err := now.Apply([]DeskOp{renamed(name)})
		if err != nil || next.Name != name {
			t.Fatalf("%q: %+v, %v", name, next, err)
		}
		now = next
		states, backs = append(states, now), append(backs, back)
	}
	made, _, err := Empty("d").Apply(states[2].build())
	if err != nil {
		t.Fatal(err)
	}
	equal(t, "made anew", made, states[2])
	for i := len(backs) - 1; i >= 0; i-- {
		if now, _, err = now.Apply(backs[i]); err != nil {
			t.Fatal(err)
		}
		equal(t, "one back", now, states[i])
	}
}

func TestNamesThatCannotBe(t *testing.T) {
	d := wired(t)
	for says, name := range map[string]string{
		"blank":              "   ",
		"space before it":    " Studio",
		"space after it":     "Studio ",
		"two lines":          "Stu\ndio",
		"a control in it":    "Stu\x00dio",
		"longer than a rack": strings.Repeat("ä", project.MaxNameRunes+1),
	} {
		if _, _, err := d.Apply([]DeskOp{renamed(name)}); err == nil {
			t.Errorf("%s: taken", says)
		}
	}
	if _, _, err := d.Apply([]DeskOp{renamed(strings.Repeat("ä", project.MaxNameRunes))}); err != nil {
		t.Errorf("the longest name: %v", err)
	}
}

func TestANamedDeskIsKeptWithWhateverStandsOnIt(t *testing.T) {
	store := Open(memoryOfAll{memory{}})
	for desk, ops := range map[string][]DeskOp{"empty": nil, "alone": {rack("left", "real")}} {
		named := DeskChange{ID: "one", Desk: desk, Ops: append(ops, renamed("Studio"))}
		kept, _, err := store.Change(named, anything)
		if err != nil || kept.Bare() {
			t.Fatalf("%s: %+v, %v", desk, kept, err)
		}
		again, _, err := store.Change(named, anything)
		if err != nil || again.Revision() != kept.Revision() {
			t.Errorf("%s, the same change sent twice: %v", desk, err)
		}
	}
	if desks, err := store.Kept(); err != nil || len(desks) != 2 {
		t.Fatalf("%+v, %v", desks, err)
	}
	if err := store.ReplaceAll(nil); err != nil {
		t.Fatal(err)
	}
	if !unkept(t, store) {
		t.Error("a named desk that is not among the new ones stays")
	}
}

// memoryOfAll is a memory that reads a desk of any format.
type memoryOfAll struct{ memory }

func (m memoryOfAll) Read(id string) (Kept, error) {
	kept, ok := m.memory[id]
	if !ok {
		return kept, fs.ErrNotExist
	}
	return kept, nil
}
