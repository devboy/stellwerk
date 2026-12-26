package desk

import (
	"errors"
	"io/fs"
	"maps"
	"slices"
	"testing"
)

// memory is a shelf without a disk.
type memory map[string]Kept

func (memory) Exclusive() (func(), error) { return func() {}, nil }
func (m memory) IDs() ([]string, error)   { return slices.Sorted(maps.Keys(m)), nil }
func (m memory) Read(id string) (Kept, error) {
	kept, ok := m[id]
	if !ok {
		return kept, fs.ErrNotExist
	}
	if kept.Desk.Format != Format {
		return kept, &DamagedError{errors.New("another format")}
	}
	return kept, nil
}
func (m memory) Write(k Kept) error { m[k.Desk.ID] = k; return nil }

func anything(Desk, Desk) error { return nil }

func TestAChangeIsMadeOnceAndOnlyOnTheStateItWasMadeOn(t *testing.T) {
	shelf := memory{}
	store := Open(shelf)
	first := DeskChange{ID: "one", Desk: "d", Ops: []DeskOp{rack("left", "real")}}
	desk, back, err := store.Change(first, anything)
	if err != nil || len(desk.Things) != 1 {
		t.Fatalf("the first change does not make the desk: %v", err)
	}
	again, backAgain, err := store.Change(first, anything)
	if err != nil || again.Revision() != desk.Revision() {
		t.Errorf("the same change sent twice: %v", err)
	}
	equal(t, "the way back of a change sent twice", backAgain, back)
	if _, _, err := store.Change(DeskChange{ID: "two", Desk: "d", Ops: []DeskOp{rack("right", "v2")}}, anything); !errors.Is(err, ErrConflict) {
		t.Errorf("a change on an older state: %v", err)
	}
	undone, _, err := store.Change(DeskChange{ID: "three", Desk: "d", Base: desk.Revision(), Ops: back}, anything)
	if err != nil || len(undone.Things) != 0 {
		t.Errorf("the change is not taken back: %v", err)
	}
}

func TestARefusedChangeKeepsTheDesk(t *testing.T) {
	shelf := memory{}
	store := Open(shelf)
	no := errors.New("no such rack")
	_, _, err := store.Change(DeskChange{ID: "one", Desk: "d", Ops: []DeskOp{rack("left", "gone")}}, func(before, next Desk) error {
		if len(before.Things) != 0 || len(next.Things) != 1 {
			t.Error("the judge does not see both states")
		}
		return no
	})
	if !errors.Is(err, no) || len(shelf) != 0 {
		t.Errorf("kept %v, %v", shelf, err)
	}
	var invalid *InvalidError
	for _, change := range []DeskChange{{ID: "one", Desk: "d"}, {ID: "", Desk: "d", Ops: []DeskOp{rack("left", "real")}}, {ID: "one", Desk: "../d", Ops: []DeskOp{rack("left", "real")}}} {
		if _, _, err := store.Change(change, anything); !errors.As(err, &invalid) {
			t.Errorf("%+v: %v", change, err)
		}
	}
}

func TestADeskThatCannotBeReadIsNamedAndLeftAlone(t *testing.T) {
	newer := Empty("newer")
	newer.Format++
	shelf := memory{"d": {Desk: Empty("d")}, "newer": {Desk: newer}, "wrong": {Desk: Empty("other")}}
	store := Open(shelf)
	desks, damaged, err := store.All()
	if err != nil || len(desks) != 1 || !slices.Equal(damaged, []string{"newer", "wrong"}) {
		t.Fatalf("%v %v %v", desks, damaged, err)
	}
	var unreadable *DamagedError
	if _, _, err := store.Change(DeskChange{ID: "one", Desk: "newer", Ops: []DeskOp{rack("left", "real")}}, anything); !errors.As(err, &unreadable) {
		t.Errorf("a damaged desk was changed: %v", err)
	}
	if shelf["newer"].Desk.Format != newer.Format {
		t.Error("a damaged desk was written over")
	}
}
