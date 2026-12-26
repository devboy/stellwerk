package browser

import (
	"io/fs"
	"strings"

	"github.com/devboy/stellwerk/internal/desk"
)

// deskShelf keeps each desk in a record of its own, which a Stellwerk without desks leaves alone.
type deskShelf struct{ *session }

const deskRecords = "desk/"

func (deskShelf) Exclusive() (func(), error) { return func() {}, nil }

func (s deskShelf) IDs() ([]string, error) {
	names, err := s.names()
	ids := []string{}
	for _, name := range names {
		if id, ok := strings.CutPrefix(name, deskRecords); ok {
			ids = append(ids, id)
		}
	}
	return ids, err
}

func (s deskShelf) Read(id string) (desk.Kept, error) {
	data, err := s.read(deskRecords + id)
	if err == nil && data == nil {
		err = fs.ErrNotExist
	}
	if err != nil {
		return desk.Kept{}, err
	}
	return desk.DecodeKept(data)
}

func (s deskShelf) Write(kept desk.Kept) error { return s.write(deskRecords+kept.Desk.ID, kept) }

func (s deskShelf) Remove(id string) error {
	s.remove(deskRecords + id)
	return nil
}
