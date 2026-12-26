package filestore

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/durable"
)

// deskShelf keeps each desk in a file of its own, which a Stellwerk without desks leaves alone.
type deskShelf struct{ dir string }

// OpenDesks keeps desks in dir.
func OpenDesks(dir string) *desk.Store { return desk.Open(deskShelf{dir}) }

func (s deskShelf) path(id string) string { return filepath.Join(s.dir, id+".json") }

func (s deskShelf) Exclusive() (func(), error) { return durable.Lock(s.dir) }

func (s deskShelf) IDs() ([]string, error) {
	files, err := os.ReadDir(s.dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	ids := []string{}
	for _, file := range files {
		if id, ok := strings.CutSuffix(file.Name(), ".json"); ok && desk.ValidID(id) {
			ids = append(ids, id)
		}
	}
	return ids, nil
}

func (s deskShelf) Read(id string) (desk.Kept, error) {
	data, err := os.ReadFile(s.path(id))
	if err != nil {
		return desk.Kept{}, err
	}
	return desk.DecodeKept(data)
}

func (s deskShelf) Remove(id string) error {
	err := os.Remove(s.path(id))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func (s deskShelf) Write(kept desk.Kept) error {
	data, err := json.MarshalIndent(kept, "", "  ")
	if err != nil {
		return err
	}
	_, err = durable.Replace(s.path(kept.Desk.ID), data)
	return err
}
