package desk

import (
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"slices"
	"sync"
)

// ErrConflict means that a change was made on an older state of the desk.
var ErrConflict = errors.New("the desk has changed since it was loaded")

// InvalidError rejects a change.
type InvalidError struct{ Err error }

func (e *InvalidError) Error() string { return e.Err.Error() }
func (e *InvalidError) Unwrap() error { return e.Err }

// DamagedError says that a kept desk cannot be read. It is never written over.
type DamagedError struct{ Err error }

func (e *DamagedError) Error() string { return "The desk cannot be read. It was left as it is." }
func (e *DamagedError) Unwrap() error { return e.Err }

// Kept is a desk with the change that led to it and what takes that back.
type Kept struct {
	Desk   Desk     `json:"desk"`
	Change string   `json:"change"`
	Back   []DeskOp `json:"back"`
	// Gone means that the desk is not kept: the change left it Bare. It is remembered, so that sent again it is not
	// refused as one on an older state.
	Gone bool `json:"gone,omitempty"`
}

// DecodeKept reads what a shelf holds, or gives a DamagedError.
func DecodeKept(data []byte) (Kept, error) {
	var k Kept
	err := decodeStrictly(data, &k)
	if err == nil {
		err = k.Desk.Validate()
	}
	if err != nil {
		return k, &DamagedError{err}
	}
	return k, nil
}

// Shelf is where desks are kept, each by itself and apart from the racks.
type Shelf interface {
	// Exclusive keeps other writers out until release is called.
	Exclusive() (release func(), err error)
	IDs() ([]string, error)
	// Read gives fs.ErrNotExist for a desk that is not kept, and a DamagedError for one that makes no sense.
	Read(id string) (Kept, error)
	Write(Kept) error
}

// Store applies the rules of desks to what a shelf holds.
type Store struct {
	mu    sync.Mutex
	shelf Shelf
}

// Judge refuses a change that a desk alone cannot judge, such as one that puts a rack on it that does not exist.
type Judge func(before, next Desk) error

func Open(shelf Shelf) *Store { return &Store{shelf: shelf} }

// All gives every desk that can be read, and the ids of those that cannot.
func (s *Store) All() (desks []Desk, damaged []string, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	ids, err := s.shelf.IDs()
	if err != nil {
		return nil, nil, err
	}
	desks, damaged = []Desk{}, []string{}
	for _, id := range ids {
		kept, err := s.read(id)
		var unreadable *DamagedError
		switch {
		case errors.As(err, &unreadable):
			damaged = append(damaged, id)
		case err != nil:
			return nil, nil, err
		case !kept.Gone:
			desks = append(desks, kept.Desk)
		}
	}
	return desks, damaged, nil
}

// Kept gives every desk there is more to than a rack by itself. One that cannot be read is an error: whoever takes all
// of them must not leave one behind unsaid.
func (s *Store) Kept() ([]Desk, error) {
	all, damaged, err := s.All()
	if err == nil && len(damaged) > 0 {
		err = &DamagedError{fmt.Errorf("desk %s", damaged[0])}
	}
	return slices.DeleteFunc(all, Desk.Bare), err
}

// ReplaceAll puts these desks in the place of all there are. A desk that is not among them is gone.
func (s *Store) ReplaceAll(next []Desk) error {
	byID := make(map[string]Desk, len(next))
	for _, d := range next {
		if _, twice := byID[d.ID]; twice {
			return &InvalidError{fmt.Errorf("the desk %q is there twice", d.ID)}
		}
		if err := d.Validate(); err != nil {
			return &InvalidError{err}
		}
		byID[d.ID] = d
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	release, err := s.shelf.Exclusive()
	if err != nil {
		return err
	}
	defer release()
	ids, err := s.shelf.IDs()
	if err != nil {
		return err
	}
	for _, id := range ids {
		before, err := s.read(id)
		if err != nil {
			return err
		}
		if _, stays := byID[id]; !stays && (!before.Gone || len(before.Desk.Things) > 0) {
			byID[id] = Empty(id)
		}
	}
	for _, id := range slices.Sorted(maps.Keys(byID)) {
		if err := s.shelf.Write(Kept{Desk: byID[id], Back: []DeskOp{}, Gone: byID[id].Bare()}); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) read(id string) (Kept, error) {
	kept, err := s.shelf.Read(id)
	if err == nil && kept.Desk.ID != id {
		err = &DamagedError{errors.New("it holds another desk")}
	}
	return kept, err
}

// Change makes one change on the state it names and gives the desk as it is then, with what takes it back. The first
// change of a desk makes it. One that was the last to be made is not made again. A desk left Bare is not kept, and what
// takes that back makes it anew.
func (s *Store) Change(c DeskChange, judge Judge) (next Desk, back []DeskOp, err error) {
	if !ValidID(c.ID) || !ValidID(c.Desk) || len(c.Ops) == 0 {
		return next, nil, &InvalidError{errors.New("a change names itself and its desk, and does something")}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	release, err := s.shelf.Exclusive()
	if err != nil {
		return next, nil, err
	}
	defer release()
	kept, err := s.read(c.Desk)
	revision := ""
	switch {
	case errors.Is(err, fs.ErrNotExist):
		kept.Desk = Empty(c.Desk)
	case err != nil:
		return next, nil, err
	case kept.Change == c.ID:
		return kept.Desk, kept.Back, nil
	case kept.Gone:
	default:
		revision = kept.Desk.Revision()
	}
	if c.Base != revision {
		return next, nil, ErrConflict
	}
	next, back, err = kept.Desk.Apply(c.Ops)
	if err != nil {
		return next, nil, &InvalidError{err}
	}
	if err := judge(kept.Desk, next); err != nil {
		return next, nil, err
	}
	if !next.Bare() {
		return next, back, s.shelf.Write(Kept{Desk: next, Change: c.ID, Back: back})
	}
	if revision == "" {
		return next, back, nil
	}
	gone := Kept{Desk: Empty(c.Desk), Change: c.ID, Back: kept.Desk.build(), Gone: true}
	return gone.Desk, gone.Back, s.shelf.Write(gone)
}
