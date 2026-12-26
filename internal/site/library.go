package site

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// The library of a site is an index, which every search reads, and the modules in files of a few dozen. They lie in the
// order of their names, as they are listed, so that going through a list asks for few files.
const chunkModules = 32

// index is data/library/index.json. The module at place n is in the file n/size; a file is asked for with its version,
// so that a page open since before a new one notices that a module has moved.
type index struct {
	Size    int             `json:"size"`
	Files   []string        `json:"files"`
	Modules []library.Entry `json:"modules"`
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
	listed := index{Size: chunkModules, Files: []string{}, Modules: entries}
	for chunk := range slices.Chunk(named, chunkModules) {
		version, err := writeJSON(filepath.Join(dir, fmt.Sprintf("%d.json", len(listed.Files))), chunk)
		if err != nil {
			return "", err
		}
		listed.Files = append(listed.Files, version)
	}
	return writeJSON(filepath.Join(dir, "index.json"), listed)
}
