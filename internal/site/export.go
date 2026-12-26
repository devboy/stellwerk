package site

import (
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/project"
)

// Export writes the modules of a project as library folders, with their photographs copied from the given folders of
// panel pictures. The first folder that has a picture wins. It gives how many modules and photographs it wrote.
func Export(projectFile, into string, pictureDirs []string) (modules, photos int, err error) {
	p, err := filestore.ReadProject(projectFile)
	if err != nil {
		return 0, 0, err
	}
	if err := filestore.CheckFolderNames(p.Definitions); err != nil {
		return 0, 0, err
	}
	photo := func(asset *project.Asset, id, variant string) error {
		if asset == nil || !filepath.IsLocal(asset.Path) {
			return nil
		}
		for _, dir := range pictureDirs {
			// A folder of uploads holds the files themselves; the shipped ones are below panels/.
			for _, file := range []string{filepath.Join(dir, path.Base(asset.Path)), filepath.Join(dir, filepath.FromSlash(asset.Path))} {
				data, err := os.ReadFile(file)
				if err != nil {
					continue
				}
				folder, err := filestore.ModuleDir(into, id, variant)
				if err != nil {
					return err
				}
				if err := os.MkdirAll(folder, 0o755); err != nil {
					return err
				}
				photos++
				return os.WriteFile(filepath.Join(folder, "photo"+strings.ToLower(filepath.Ext(file))), data, 0o644)
			}
		}
		return nil
	}
	for _, d := range p.Definitions {
		if err := filestore.WriteModule(into, d); err != nil {
			return modules, photos, err
		}
		modules++
		if len(d.Variants) == 0 {
			if err := photo(d.PanelAsset, d.ID, ""); err != nil {
				return modules, photos, err
			}
		}
		for _, v := range d.Variants {
			if err := photo(v.PanelAsset, d.ID, v.ID); err != nil {
				return modules, photos, err
			}
		}
	}
	return modules, photos, nil
}
