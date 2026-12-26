// Package browser is the app as it runs without a server: the same rules over records that the browser keeps.
package browser

import (
	"context"
	"encoding/json"
	"io/fs"

	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
)

// Store is what the browser keeps for one user. It keeps other windows out while an operation runs, and afterwards
// takes over what the operation wrote, all of it or nothing.
type Store interface {
	// Record gives a record, or nil if there is none of this name.
	Record(name string) ([]byte, error)
	// Names lists the records there are.
	Names() ([]string, error)
	// Picture gives a picture by the path modules refer to it by, or fs.ErrNotExist.
	Picture(path string) ([]byte, error)
}

// Changes are what an operation wrote.
type Changes struct {
	Records  map[string][]byte
	Pictures map[string][]byte
}

// State is one rack as it is kept: the rack, and the modules that are not as the site ships them.
type State struct {
	Rack library.Rack    `json:"rack"`
	Own  library.Library `json:"own"`
}

// Core answers operations over what a site ships: its modules, asked for as they are wanted, and what someone finds who has
// no rack of their own.
type Core struct {
	Library library.Catalog
	Begin   example.Beginning
	Gear    gear.Catalog
}

func (c Core) compose(s *session) (app.App, error) {
	rack, err := s.document(rackRecord)
	if err != nil {
		return app.App{}, err
	}
	desks := desk.Open(deskShelf{s})
	planner := planning.Open(&shelf{s}, rack, desks)
	return app.New(app.Ports{
		Rack: func(id string) (app.Rack, error) {
			if id == "" {
				return planner.Rack(), nil
			}
			document, err := planner.Document(id)
			if err != nil {
				return nil, err
			}
			return document, nil
		},
		Versions: planner, Pictures: pictures{s}, Library: c.Library, Desks: desks, Gear: c.Gear,
	}), nil
}

func (c Core) run(ctx context.Context, s *session, operation string, params []byte, blobs map[string][]byte) (any, error) {
	api, err := c.compose(s)
	if err != nil {
		return nil, err
	}
	return contract.Dispatch(ctx, api, operation, params, blobs)
}

// Call runs one operation. What it wrote is only given if it worked.
func (c Core) Call(ctx context.Context, operation string, params []byte, blobs map[string][]byte, store Store) (any, Changes, error) {
	s := &session{core: c, store: store, written: Changes{Records: map[string][]byte{}, Pictures: map[string][]byte{}}}
	if err := s.begin(); err != nil {
		return nil, Changes{}, err
	}
	response, err := c.run(ctx, s, operation, params, blobs)
	if err != nil {
		return nil, Changes{}, err
	}
	if s.otherwise {
		response, err = c.asKept(ctx, s, params, response)
		if err != nil {
			return nil, Changes{}, err
		}
	}
	s.settle()
	return response, s.written, nil
}

// asKept answers a save with the rack as it will be read again, so that the revision given is the one the next save has
// to name.
func (c Core) asKept(ctx context.Context, s *session, params []byte, response any) (any, error) {
	switch response.(type) {
	case contract.RackState, contract.ImportedModules:
	default:
		return response, nil
	}
	var query contract.RackQuery
	if err := json.Unmarshal(params, &query); err != nil {
		return nil, contract.Because(contract.Malformed, err)
	}
	encoded, err := json.Marshal(query)
	if err != nil {
		return nil, err
	}
	loaded, err := c.run(ctx, s, "loadRack", encoded, nil)
	if err != nil {
		return nil, err
	}
	state := loaded.(contract.RackState)
	if _, imported := response.(contract.ImportedModules); imported {
		return contract.ImportedModules{Project: state.Project, Revision: state.Revision}, nil
	}
	return state, nil
}

// Nothing is the store of someone who has saved nothing.
type Nothing struct{}

func (Nothing) Record(string) ([]byte, error)  { return nil, nil }
func (Nothing) Names() ([]string, error)       { return nil, nil }
func (Nothing) Picture(string) ([]byte, error) { return nil, fs.ErrNotExist }
