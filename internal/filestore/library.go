package filestore

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// A library on disk has one folder per module, named by its id (maker/model), with module.json, a photograph
// (photo.png, .jpg or .webp) and a drawn face (drawing.svg). A variant's faces are in a folder of its own inside.

const (
	moduleFile  = "module.json"
	drawingFile = "drawing.svg"
)

var photoFiles = []string{"photo.png", "photo.jpg", "photo.jpeg", "photo.webp"}

// Faces are the picture files of one look of a module; "" where there is none.
type Faces struct{ Photo, Drawing string }

// Folder is what one module folder holds. Definition is nil where the folder only adds pictures.
type Folder struct {
	ID         string
	Definition *project.Definition
	// Faces by variant; "" is the module itself.
	Faces map[string]Faces
}

func facesIn(dir string) Faces {
	found := func(name string) string {
		file := filepath.Join(dir, name)
		if info, err := os.Stat(file); err == nil && info.Mode().IsRegular() {
			return file
		}
		return ""
	}
	faces := Faces{Drawing: found(drawingFile)}
	for _, name := range photoFiles {
		if faces.Photo == "" {
			faces.Photo = found(name)
		}
	}
	return faces
}

func folders(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	names := []string{}
	for _, entry := range entries {
		if entry.IsDir() {
			names = append(names, entry.Name())
		}
	}
	return names, nil
}

func readFolder(dir, id string) (Folder, error) {
	out := Folder{ID: id, Faces: map[string]Faces{"": facesIn(dir)}}
	data, err := os.ReadFile(filepath.Join(dir, moduleFile))
	switch {
	case err == nil:
		var d project.Definition
		if err := json.Unmarshal(data, &d); err != nil {
			return out, fmt.Errorf("%s: %w", id, err)
		}
		if d.ID != id {
			return out, fmt.Errorf("the folder %s holds the module %s", id, d.ID)
		}
		out.Definition = &d
	case !errors.Is(err, os.ErrNotExist):
		return out, err
	}
	variants, err := folders(dir)
	for _, variant := range variants {
		out.Faces[variant] = facesIn(filepath.Join(dir, variant))
	}
	return out, err
}

// ReadLibrary reads the module folders below dir.
func ReadLibrary(dir string) ([]Folder, error) {
	outer, err := folders(dir)
	if err != nil {
		return nil, err
	}
	out := []Folder{}
	add := func(id string) error {
		folder, err := readFolder(filepath.Join(dir, filepath.FromSlash(id)), id)
		out = append(out, folder)
		return err
	}
	for _, name := range outer {
		// The library's cases lie beside its modules.
		if name == "cases" {
			continue
		}
		// The folder of a module whose id has one part holds its files itself.
		if _, err := os.Stat(filepath.Join(dir, name, moduleFile)); err == nil || facesIn(filepath.Join(dir, name)) != (Faces{}) {
			if err := add(name); err != nil {
				return nil, err
			}
			continue
		}
		models, err := folders(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		for _, model := range models {
			if err := add(path.Join(name, model)); err != nil {
				return nil, err
			}
		}
	}
	return out, nil
}

// ModuleDir is the folder of a module or of one of its variants, checked to be inside dir.
func ModuleDir(dir, id, variant string) (string, error) {
	name := path.Join(id, variant)
	if !filepath.IsLocal(name) || strings.Contains(name, `\`) || slices.Contains(strings.Split(name, "/"), "..") {
		return "", fmt.Errorf("%q cannot name a folder", name)
	}
	return filepath.Join(dir, filepath.FromSlash(name)), nil
}

// CheckFolderNames refuses modules whose folders would be one on a file system that ignores case.
func CheckFolderNames(modules library.Library) error {
	seen := map[string]string{}
	for _, d := range modules {
		key := strings.ToLower(d.ID)
		if other, taken := seen[key]; taken {
			return fmt.Errorf("%s and %s would share a folder", other, d.ID)
		}
		seen[key] = d.ID
	}
	return nil
}

// WriteModule writes a module's data into its folder.
func WriteModule(dir string, d project.Definition) error {
	folder, err := ModuleDir(dir, d.ID, "")
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(folder, moduleFile), data, 0o644)
}
