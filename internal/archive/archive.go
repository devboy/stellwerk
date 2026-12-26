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
	// Format is the newest version of the file. A file says the oldest one that can say all of it, and from formatKinds on
	// also what it holds.
	Format      = 2
	formatPlain = 1
	formatKinds = 2
	// MaxBytes is the largest file.
	MaxBytes   = 512 << 20
	maxContent = 128 << 20
	maxEntries = 20000
	manifest   = "stellwerk.json"
)

// Kind is what a file holds.
type Kind string

const (
	KindEverything Kind = "everything"
	KindRack       Kind = "rack"
)

// Values are all kinds there are.
func (Kind) Values() []Kind { return []Kind{KindEverything, KindRack} }

// Archive is what the file holds: everything, or one rack. Pictures are named by the path modules refer to them by.
type Archive struct {
	Kind Kind
	// Everything is what a file of that kind holds, and Rack the one of a file with a rack.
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
	Kind    Kind                        `json:"kind,omitempty"`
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

// formatOf is the oldest format that can say what the file holds, so that an older Stellwerk opens what it can and calls
// the rest newer.
func formatOf(a Archive) int {
	if a.Kind != KindEverything || len(a.Passports) > 0 {
		return Format
	}
	if a.Locked != nil && a.Locked.Case.NeedsNewerFormat() {
		return Format
	}
	for _, p := range a.Racks {
		if p.Case.NeedsNewerFormat() {
			return Format
		}
	}
	return formatPlain
}

// endingOf is how a file of this format is named: the plain one as every version takes it.
func endingOf(format int) string {
	if format == formatPlain {
		return ".zip"
	}
	return ".stellwerk"
}

// Write puts everything, or the one rack, into one file, and gives the ending of its name.
func Write(a Archive, now time.Time) ([]byte, string, error) {
	out := contents{Format: formatOf(a), SavedAt: now.UTC().Format(time.RFC3339), Modules: []json.RawMessage{}, Racks: map[string]rack{}}
	if out.Format >= formatKinds {
		out.Kind = a.Kind
	}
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
	switch a.Kind {
	case KindRack:
		r, err := packed(a.Rack.Project)
		if err != nil {
			return nil, "", err
		}
		out.Name, out.Rack = a.Rack.Name, &r
		if out.Passport, err = json.Marshal(a.Rack.Passport); err != nil {
			return nil, "", err
		}
	case KindEverything:
		out.List = &a.Workspace
		for _, id := range slices.Sorted(maps.Keys(a.Racks)) {
			r, err := packed(a.Racks[id])
			if err != nil {
				return nil, "", err
			}
			out.Racks[id] = r
		}
		if a.Locked != nil {
			r, err := packed(*a.Locked)
			if err != nil {
				return nil, "", err
			}
			out.Locked = &r
		}
		out.Passports = map[string]json.RawMessage{}
		for id, passport := range a.Passports {
			data, err := json.Marshal(passport)
			if err != nil {
				return nil, "", err
			}
			out.Passports[id] = data
		}
	default:
		return nil, "", fmt.Errorf("there is no kind of file %q", a.Kind)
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
		return nil, "", err
	}
	return buffer.Bytes(), endingOf(out.Format), nil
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
	a.SavedAt, a.Kind = in.SavedAt, in.Kind
	// Before files said what they hold, each held everything.
	if in.Format < formatKinds {
		a.Kind = KindEverything
	}
	switch a.Kind {
	case KindRack:
		if in.Rack == nil {
			return a, errNotOurs
		}
		p, err := unpacked(*in.Rack)
		if err != nil {
			return a, err
		}
		a.Rack = &Rack{Name: in.Name, Project: p, Passport: planning.ReadPassport(in.Passport)}
		return a, nil
	case KindEverything:
	default:
		return a, errNewer
	}
	if in.List == nil {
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
