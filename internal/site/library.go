package site

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// The library of a site is an index, which every search reads, and the modules in files of a few dozen. They lie in the
// order of their names, as they are listed, so that going through a list asks for few files.
const chunkModules = 32

// index is data/library/index.json. The module at place n is in the file n/size. A host keeps only the files of the
// latest publication, so a page open since before may find a module moved, and then reads the index again. format tells
// it whether it can still read what it finds: it changes when a module can say something new.
type index struct {
	Format  string          `json:"format"`
	Size    int             `json:"size"`
	Files   []string        `json:"files"`
	Modules []library.Entry `json:"modules"`
}

type file struct {
	Format  string          `json:"format"`
	Modules library.Library `json:"modules"`
}

// shape names what a value of this type can say: its fields, their types and the words they know.
func shape(t reflect.Type, seen map[reflect.Type]bool) string {
	if words := t.PkgPath() != "" && t.Kind() == reflect.String; words {
		if values, ok := t.MethodByName("Values"); ok {
			return fmt.Sprint(values.Func.Call([]reflect.Value{reflect.Zero(t)})[0])
		}
	}
	switch t.Kind() {
	case reflect.Pointer, reflect.Slice:
		return "*" + shape(t.Elem(), seen)
	case reflect.Map:
		return "{" + shape(t.Elem(), seen) + "}"
	case reflect.Struct:
		if seen[t] {
			return t.Name()
		}
		seen[t] = true
		defer delete(seen, t)
		fields := make([]string, t.NumField())
		for i := range fields {
			f := t.Field(i)
			fields[i] = f.Tag.Get("json") + ":" + shape(f.Type, seen)
		}
		return "(" + strings.Join(fields, " ") + ")"
	}
	return t.Kind().String()
}

func writeJSON(path string, value any) (version string, err error) {
	encoded, err := json.Marshal(value)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:6]), os.WriteFile(path, encoded, 0o644)
}

// writeLibrary writes the index and the files of the modules, and gives the version of it all.
func writeLibrary(dir string, modules library.Library) (string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	named := slices.SortedFunc(slices.Values(modules), func(a, b project.Definition) int {
		return cmp.Or(strings.Compare(strings.ToLower(a.Model), strings.ToLower(b.Model)), strings.Compare(a.ID, b.ID))
	})
	entries, err := library.Library(named).Index()
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256([]byte(shape(reflect.TypeFor[project.Definition](), map[reflect.Type]bool{})))
	listed := index{Format: hex.EncodeToString(sum[:6]), Size: chunkModules, Files: []string{}, Modules: entries}
	for chunk := range slices.Chunk(named, chunkModules) {
		version, err := writeJSON(filepath.Join(dir, fmt.Sprintf("%d.json", len(listed.Files))), file{listed.Format, chunk})
		if err != nil {
			return "", err
		}
		listed.Files = append(listed.Files, version)
	}
	return writeJSON(filepath.Join(dir, "index.json"), listed)
}
