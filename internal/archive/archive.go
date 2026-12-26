// Package archive is the file that holds racks with pictures of the user's own: everything there is, with versions and
// patches, or one rack to hand to somebody. It is the way out of a browser or a data folder and into another one.
package archive

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"regexp"
	"slices"
	"time"

	"github.com/devboy/stellwerk/internal/panelimage"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

const (
	// A file with everything and no passport has the format every Stellwerk reads. All others say what they are.
	formatPlain = 1
	// Format is the newest version of the file.
	Format = 2
	// MaxBytes is the largest file.
	MaxBytes   = 512 << 20
	maxContent = 128 << 20
	maxEntries = 20000
	manifest   = "stellwerk.json"
)

const (
	kindRack       = "rack"
	kindEverything = "everything"
)

// Archive is what the file holds: everything, or one rack. Pictures are named by the path modules refer to them by.
type Archive struct {
	planning.Everything
	Rack     *Rack
	Pictures map[string][]byte
	// SavedAt is when the file was written.
	SavedAt string
}

// Rack is one rack as it is handed to somebody.
type Rack struct {
	Name    string
	Project project.Project
	// Passport is none if the file has none that can be read.
	Passport planning.Passport
}

var (
	errNewer    = errors.New("This file was saved by a newer Stellwerk. Reload the page and open it again.")
	errNotOurs  = errors.New("This is not a file as Stellwerk saves it.")
	picturePath = regexp.MustCompile(`^panels/[a-z0-9][a-z0-9._-]{0,127}\.(png|jpe?g|webp)$`)
)

// A rack as it is in the file: its modules are named by their places in the list they share.
type rack struct {
	Modules []int           `json:"modules"`
	Project project.Project `json:"project"`
}

type contents struct {
	Format  int                         `json:"format"`
	Kind    string                      `json:"kind,omitempty"`
	SavedAt string                      `json:"savedAt"`
	List    *planning.PlanningWorkspace `json:"list,omitempty"`
	Modules []json.RawMessage           `json:"modules"`
	Racks   map[string]rack             `json:"racks,omitempty"`
	Locked  *rack                       `json:"locked,omitempty"`
	// Passports are read one by one, so that a damaged one is only that rack's loss.
	Passports map[string]json.RawMessage `json:"passports,omitempty"`
	Name      string                     `json:"name,omitempty"`
	Rack      *rack                      `json:"rack,omitempty"`
	Passport  json.RawMessage            `json:"passport,omitempty"`
}

// Write puts everything, or the one rack, into one file.
func Write(a Archive, now time.Time) ([]byte, error) {
	out := contents{Format: formatPlain, SavedAt: now.UTC().Format(time.RFC3339), Modules: []json.RawMessage{}, Racks: map[string]rack{}}
	// Versions share almost all of their modules, which are written once.
	listed := map[string]int{}
	packed := func(p project.Project) (rack, error) {
		r := rack{Modules: make([]int, 0, len(p.Definitions)), Project: p}
		r.Project.Definitions = nil
		for _, d := range p.Definitions {
			data, err := json.Marshal(d)
			if err != nil {
				return r, err
			}
			at, ok := listed[string(data)]
			if !ok {
				at = len(out.Modules)
				listed[string(data)] = at
				out.Modules = append(out.Modules, data)
			}
			r.Modules = append(r.Modules, at)
		}
		return r, nil
	}
	if single := a.Rack; single != nil {
		out.Format, out.Kind, out.Name = Format, kindRack, single.Name
		r, err := packed(single.Project)
		if err != nil {
			return nil, err
		}
		out.Rack = &r
		if out.Passport, err = json.Marshal(single.Passport); err != nil {
			return nil, err
		}
	} else {
		out.List = &a.Workspace
		for _, id := range slices.Sorted(maps.Keys(a.Racks)) {
			r, err := packed(a.Racks[id])
			if err != nil {
				return nil, err
			}
			out.Racks[id] = r
		}
		if a.Locked != nil {
			r, err := packed(*a.Locked)
			if err != nil {
				return nil, err
			}
			out.Locked = &r
		}
		if len(a.Passports) > 0 {
			out.Format, out.Kind, out.Passports = Format, kindEverything, map[string]json.RawMessage{}
			for id, passport := range a.Passports {
				data, err := json.Marshal(passport)
				if err != nil {
					return nil, err
				}
				out.Passports[id] = data
			}
		}
	}
	var buffer bytes.Buffer
	zipped := zip.NewWriter(&buffer)
	entry, err := zipped.Create(manifest)
	if err == nil {
		err = json.NewEncoder(entry).Encode(out)
	}
	for _, path := range slices.Sorted(maps.Keys(a.Pictures)) {
		if err != nil {
			break
		}
		// Pictures are compressed already.
		var file io.Writer
		if file, err = zipped.CreateHeader(&zip.FileHeader{Name: path, Method: zip.Store}); err == nil {
			_, err = file.Write(a.Pictures[path])
		}
	}
	if err = errors.Join(err, zipped.Close()); err != nil {
		return nil, err
	}
	return buffer.Bytes(), nil
}

func readEntry(file *zip.File, limit int64) ([]byte, error) {
	r, err := file.Open()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err == nil && int64(len(data)) > limit {
		err = errors.New("a part of the file is too large")
	}
	return data, err
}

// Read takes a file apart. The file is input from outside.
func Read(data []byte) (Archive, error) {
	a := Archive{Pictures: map[string][]byte{}}
	if len(data) > MaxBytes {
		return a, fmt.Errorf("the file is larger than %d MB", MaxBytes>>20)
	}
	zipped, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(zipped.File) > maxEntries {
		return a, errNotOurs
	}
	var listing []byte
	total := int64(0)
	for _, file := range zipped.File {
		limit := int64(panelimage.MaxCanonicalBytes)
		if file.Name == manifest {
			limit = maxContent
		} else if !picturePath.MatchString(file.Name) {
			return a, errNotOurs
		}
		content, err := readEntry(file, limit)
		if err != nil {
			return a, errNotOurs
		}
		if total += int64(len(content)); total > 2*MaxBytes {
			return a, errNotOurs
		}
		if file.Name == manifest {
			listing = content
		} else {
			a.Pictures[file.Name] = content
		}
	}
	var version struct {
		Format int `json:"format"`
	}
	if listing == nil || json.Unmarshal(listing, &version) != nil || version.Format < 1 {
		return a, errNotOurs
	}
	if version.Format > Format {
		return a, errNewer
	}
	var in contents
	decoder := json.NewDecoder(bytes.NewReader(listing))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&in); err != nil {
		return a, errNotOurs
	}
	modules := make([]project.Definition, len(in.Modules))
	for i, raw := range in.Modules {
		if err := json.Unmarshal(raw, &modules[i]); err != nil {
			return a, errNotOurs
		}
	}
	unpacked := func(r rack) (project.Project, error) {
		p := r.Project
		p.Definitions = make([]project.Definition, len(r.Modules))
		for i, at := range r.Modules {
			if at < 0 || at >= len(modules) {
				return p, errNotOurs
			}
			p.Definitions[i] = modules[at]
		}
		project.Upgrade(&p)
		return p, nil
	}
	a.SavedAt = in.SavedAt
	if in.Format >= Format && in.Kind == kindRack {
		if in.Rack == nil {
			return a, errNotOurs
		}
		p, err := unpacked(*in.Rack)
		if err != nil {
			return a, err
		}
		a.Rack = &Rack{Name: in.Name, Project: p, Passport: planning.ReadPassport(in.Passport)}
		return a, nil
	}
	if in.List == nil || in.Format >= Format && in.Kind != kindEverything {
		return a, errNotOurs
	}
	a.Workspace, a.Racks = *in.List, map[string]project.Project{}
	for id, r := range in.Racks {
		if a.Racks[id], err = unpacked(r); err != nil {
			return a, err
		}
	}
	if in.Locked != nil {
		p, err := unpacked(*in.Locked)
		if err != nil {
			return a, err
		}
		a.Locked = &p
	}
	for id, data := range in.Passports {
		if passport := planning.ReadPassport(data); passport.ID != "" && a.Racks[id].Version != 0 {
			if a.Passports == nil {
				a.Passports = map[string]planning.Passport{}
			}
			a.Passports[id] = passport
		}
	}
	return a, nil
}
