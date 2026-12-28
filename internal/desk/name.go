package desk

import (
	"errors"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

// RenameDesk calls the desk something; with an empty name it goes by none again.
type RenameDesk struct {
	Name string `json:"name"`
}

func (o RenameDesk) apply(d *Desk) (DeskOp, error) {
	back := RenameDesk{d.Name}
	d.Name = o.Name
	return DeskOp{Rename: &back}, nil
}

// validateName holds a desk's name to what a rack's is held to, and takes it only without space around it.
func (d Desk) validateName() error {
	if d.Name == "" {
		return nil
	}
	if d.Name != strings.TrimSpace(d.Name) {
		return errors.New("a name has no space around it")
	}
	return project.ValidateName(d.Name)
}
