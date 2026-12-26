// Package site builds what the app needs to run from plain files: the shipped library with its pictures, the first
// rack, and the answers that show it before the browser core has loaded.
package site

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// Options say what goes into the site.
type Options struct {
	// Out is the built web app; its data and library are added here.
	Out string
	// Project is the first rack with its modules; without one, it is the demonstration rack.
	Project string
	// Libraries are folders of modules that add to or replace those of the project, the later before the earlier.
	Libraries []string
	// Shipped is the folder that pictures named by a path (panels/…) are found in.
	Shipped string
	// Public lets only drawn faces and photographs that are cleared into the site.
	Public bool
}

// Report says what was built.
type Report struct {
	Modules, Photos, Drawings, Withheld, Missing int
}

// source is a picture file that belongs to a module's face.
type source struct {
	// address is the path the module refers to the picture by; out is its folder in the site, without the file ending.
	address, file, out string
}

type builder struct {
	Options
	report   Report
	pictures []source
	// private are the digests of photographs that must not be in the site in any form.
	private map[string]string
}

// Build adds data and library to a built web app and checks that nothing private got in.
func Build(o Options) (Report, error) {
	b := &builder{Options: o, private: map[string]string{}}
	p, modules, err := b.read()
	if err != nil {
		return b.report, err
	}
	if err := filestore.CheckFolderNames(modules); err != nil {
		return b.report, err
	}
	// The app's own copy of the shipped pictures is not used here, and they are not cleared.
	if err := os.RemoveAll(filepath.Join(o.Out, "panels")); err != nil {
		return b.report, err
	}
	for _, dir := range []string{"library", "data"} {
		if err := os.RemoveAll(filepath.Join(o.Out, dir)); err != nil {
			return b.report, err
		}
	}
	addresses, written, err := b.writePictures()
	if err != nil {
		return b.report, err
	}
	for _, d := range modules {
		if err := filestore.WriteModule(filepath.Join(o.Out, "library"), d); err != nil {
			return b.report, err
		}
	}
	b.report.Modules = len(modules)
	if err := b.writeData(p, modules, addresses); err != nil {
		return b.report, err
	}
	return b.report, Check(o.Out, written, b.private)
}

// first is the rack the site starts with.
func (b *builder) first() (project.Project, error) {
	if b.Project == "" {
		return data.Demo()
	}
	p, err := filestore.ReadProject(b.Project)
	if err != nil {
		return p, fmt.Errorf("read %s: %w", b.Project, err)
	}
	return p, nil
}

// read puts the public library, the project and the library folders together, and collects the pictures that may go in.
func (b *builder) read() (project.Project, library.Library, error) {
	p, err := b.first()
	if err != nil {
		return p, nil, err
	}
	public, err := data.Library()
	if err != nil {
		return p, nil, err
	}
	modules := library.Library(library.Join(library.Rack{}, public, p.Definitions).Definitions)
	at := map[string]int{}
	for i, d := range modules {
		at[d.ID] = i
	}
	faces := map[string]filestore.Faces{}
	for _, dir := range b.Libraries {
		folders, err := filestore.ReadLibrary(dir)
		if err != nil {
			return p, nil, err
		}
		for _, folder := range folders {
			if folder.Definition != nil {
				if i, known := at[folder.ID]; known {
					modules[i] = *folder.Definition
				} else {
					at[folder.ID] = len(modules)
					modules = append(modules, *folder.Definition)
				}
			}
			for variant, found := range folder.Faces {
				key := path.Join(folder.ID, variant)
				both := faces[key]
				if found.Photo != "" {
					both.Photo = found.Photo
				}
				if found.Drawing != "" {
					both.Drawing = found.Drawing
				}
				faces[key] = both
			}
		}
	}
	for i := range modules {
		d := &modules[i]
		if err := b.face(&d.PanelAsset, &d.Drawing, d.ID, faces); err != nil {
			return p, nil, err
		}
		for j := range d.Variants {
			v := &d.Variants[j]
			key := path.Join(d.ID, v.ID)
			// The default look may keep its pictures in the module's own folder.
			if v.ID == d.DefaultVariant && faces[key] == (filestore.Faces{}) {
				key = d.ID
			}
			if err := b.face(&v.PanelAsset, &v.Drawing, key, faces); err != nil {
				return p, nil, err
			}
		}
	}
	p.Definitions = modules
	return p, modules, nil
}

// face decides which pictures of one look go in.
func (b *builder) face(photo, drawing **project.Asset, key string, faces map[string]filestore.Faces) error {
	if asset := *photo; asset != nil && asset.Path != "" {
		file := faces[key].Photo
		if file == "" && b.Shipped != "" && filepath.IsLocal(asset.Path) {
			if shipped := filepath.Join(b.Shipped, filepath.FromSlash(asset.Path)); exists(shipped) {
				file = shipped
			}
		}
		switch {
		case file == "":
			b.report.Missing++
		case b.Public && !asset.Permission.Cleared():
			b.report.Withheld++
			sum, err := digest(file)
			if err != nil {
				return err
			}
			b.private[sum] = file
		default:
			b.report.Photos++
			b.pictures = append(b.pictures, source{asset.Path, file, path.Join(key, "photo")})
		}
	}
	if file := faces[key].Drawing; file != "" {
		address := path.Join("drawings", key+".svg")
		*drawing = &project.Asset{Path: address, Permission: project.PermissionOwn}
		b.report.Drawings++
		b.pictures = append(b.pictures, source{address, file, path.Join(key, "drawing")})
	}
	return nil
}

func exists(file string) bool {
	info, err := os.Stat(file)
	return err == nil && info.Mode().IsRegular()
}

func digest(file string) (string, error) {
	f, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (b *builder) writeData(p project.Project, modules library.Library, addresses map[string]contract.PictureAddress) error {
	data := filepath.Join(b.Out, "data")
	if err := os.MkdirAll(data, 0o755); err != nil {
		return err
	}
	rack, _ := library.Split(p, nil)
	files := map[string]any{"rack.json": rack, "library.json": modules, "pictures.json": addresses}
	// The first answers are worked out by the browser core itself, over what it will be given, so that their revisions are
	// the ones it will expect.
	encodedRack, err := json.Marshal(rack)
	if err != nil {
		return err
	}
	encodedLibrary, err := json.Marshal(modules)
	if err != nil {
		return err
	}
	var core browser.Core
	if err := errors.Join(json.Unmarshal(encodedLibrary, &core.Shipped), json.Unmarshal(encodedRack, &core.First)); err != nil {
		return err
	}
	for name, operation := range map[string]string{"state.json": "loadRack", "planning.json": "loadPlanning"} {
		response, _, err := core.Call(context.Background(), operation, []byte("{}"), nil, browser.Nothing{})
		if err != nil {
			return fmt.Errorf("the first rack cannot be opened: %w", err)
		}
		// As the core answers: the body, and the revision beside it.
		body, revision := contract.Body(response)
		files[name] = map[string]any{"body": body, "revision": revision}
	}
	sum := sha256.Sum256(encodedLibrary)
	files["site.json"] = map[string]any{"library": hex.EncodeToString(sum[:])}
	for name, value := range files {
		encoded, err := json.Marshal(value)
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(data, name), encoded, 0o644); err != nil {
			return err
		}
	}
	return nil
}

var pictureTypes = []string{".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".svg"}

// Check fails if the built site holds a picture that was not meant to be in it, or a copy of a private one. written
// names the pictures of modules by their paths in the site.
func Check(out string, written map[string]bool, private map[string]string) error {
	var problems []error
	err := filepath.WalkDir(out, func(file string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		name, err := filepath.Rel(out, file)
		if err != nil {
			return err
		}
		name = filepath.ToSlash(name)
		// The app's own artwork and textures, and the faces it draws itself.
		own := strings.HasPrefix(name, "assets/") || strings.HasPrefix(name, "studio/") || strings.HasPrefix(name, "faces/")
		if !own && !written[name] && slices.Contains(pictureTypes, strings.ToLower(path.Ext(name))) {
			problems = append(problems, fmt.Errorf("%s is a picture that was not put there by the build", name))
		}
		if len(private) == 0 {
			return nil
		}
		sum, err := digest(file)
		if original, found := private[sum]; found {
			problems = append(problems, fmt.Errorf("%s is a copy of the private picture %s", name, original))
		}
		return err
	})
	return errors.Join(append(problems, err)...)
}
