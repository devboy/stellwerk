package app

import (
	"errors"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

const (
	rackStorage     = "The project operation could not be confirmed. Check the project folder's permissions and available disk space, then reload the project to verify its current state before retrying."
	planningStorage = "It could not be saved. Check the free disk space and the permissions of the project folder."
)

// classify turns what a rule or a storage reports into the errors of the contract.
func classify(err error) error { return classified(err, rackStorage) }

func classifyPlanning(err error) error { return classified(err, planningStorage) }

func classified(err error, storage string) error {
	var (
		known    *contract.Error
		outdated *project.RevisionConflictError
		changed  *planning.ConflictError
		invalid  *project.InvalidProjectError
		refused  *planning.InvalidError
		damaged  *planning.DamagedError
		misfit   *desk.InvalidError
		lost     *desk.DamagedError
	)
	switch {
	case errors.As(err, &known):
		return known
	case errors.As(err, &outdated), errors.As(err, &changed), errors.Is(err, desk.ErrConflict):
		return contract.Because(contract.Conflict, err)
	case errors.Is(err, planning.ErrLocked):
		return contract.Because(contract.Locked, err)
	case errors.As(err, &invalid), errors.As(err, &refused), errors.As(err, &misfit):
		return contract.Because(contract.Invalid, err)
	case errors.As(err, &damaged):
		return &contract.Error{Kind: contract.Damaged, Message: err.Error(), Cause: damaged.Err}
	case errors.As(err, &lost):
		return &contract.Error{Kind: contract.Damaged, Message: err.Error(), Cause: lost.Err}
	}
	return &contract.Error{Kind: contract.Storage, Message: storage, Cause: err}
}
