package browser

import (
	"encoding/json"
	"reflect"
	"slices"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// foundBy is the example under the records somebody has, if there is one: a rack of their own leaves no place for it.
func foundBy(records []string, begin example.Beginning) (example.Example, bool) {
	if slices.Contains(records, rackRecord) {
		return example.Example{}, false
	}
	return begin.For(len(records) > 0), true
}

func (s *session) begin() error {
	names, err := s.store.Names()
	if err != nil {
		return &project.StorageError{Err: err}
	}
	if found, ok := foundBy(names, s.core.Begin); ok {
		s.beneath, err = recordsOf(found)
	}
	return err
}

// settle keeps the example with the first thing that is kept, so that it is the user's from then on whatever the site
// begins with later.
func (s *session) settle() {
	if len(s.written.Records) == 0 {
		return
	}
	for name, record := range s.beneath {
		if _, changed := s.written.Records[name]; !changed {
			s.written.Records[name] = record
		}
	}
}

// recordsOf are the records somebody would have who had made the example.
func recordsOf(e example.Example) (map[string][]byte, error) {
	values := map[string]any{}
	for id, rack := range e.Racks {
		name := versionRecords + id
		if id == planning.RackID {
			name = rackRecord
		}
		values[name] = State{Rack: rack, Own: library.Library{}}
	}
	// The list of someone with one rack needs no record.
	if list := e.List(); !reflect.DeepEqual(list, planning.NewWorkspace()) {
		values[listRecord] = list
	}
	if e.Desk != nil {
		values[deskRecords+e.Desk.ID] = desk.Kept{Desk: *e.Desk, Back: []desk.DeskOp{}}
	}
	records := make(map[string][]byte, len(values))
	for name, value := range values {
		data, err := json.Marshal(value)
		if err != nil {
			return nil, err
		}
		records[name] = data
	}
	return records, nil
}
