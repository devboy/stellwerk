package app

import (
	"context"
	"errors"
	"io/fs"
	"maps"
	"slices"
	"time"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

func (a App) SaveEverything(context.Context, contract.None) (contract.File, error) {
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return contract.File{}, unsupported(noVersions)
	}
	all, err := a.ports.Versions.Everything()
	if err != nil {
		return contract.File{}, classifyPlanning(err)
	}
	if err := a.lighten(&all); err != nil {
		return contract.File{}, err
	}
	// With passports only a Stellwerk that knows them can open it, and it is named like its other files.
	now, ending := time.Now(), ".zip"
	if len(all.Passports) > 0 {
		ending = fileEnding
	}
	return a.packed(archive.Archive{Everything: all}, racksOf(&all), "stellwerk-"+now.Format("2006-01-02")+ending, now)
}

// packed is a file with these racks and the pictures of their own that they show.
func (a App) packed(what archive.Archive, racks []project.Project, name string, now time.Time) (contract.File, error) {
	what.Pictures = map[string][]byte{}
	for _, p := range racks {
		for _, path := range picturesOf(p.Definitions) {
			if _, have := what.Pictures[path]; have {
				continue
			}
			data, err := a.ports.Pictures.Read(path)
			// A picture that comes with the app, or is lost already, is not the user's to carry.
			if errors.Is(err, fs.ErrNotExist) {
				continue
			}
			if err != nil {
				return contract.File{}, classify(err)
			}
			what.Pictures[path] = data
		}
	}
	data, err := archive.Write(what, now)
	if err != nil {
		return contract.File{}, classify(err)
	}
	return contract.File{Name: name, MediaType: "application/zip", Content: data}, nil
}

// restored keeps the pictures of a file and gives the names they are kept by now.
func (a App) restored(pictures map[string][]byte) map[string]string {
	moved := map[string]string{}
	for _, path := range slices.Sorted(maps.Keys(pictures)) {
		// Pictures that are kept in another form than the uploads stay where the app has them.
		kept, err := a.ports.Pictures.Restore(pictures[path])
		if err == nil {
			moved[path] = kept
		}
	}
	return moved
}

func (a App) OpenEverything(_ context.Context, q contract.ArchiveUpload) (contract.None, error) {
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return contract.None{}, unsupported(noVersions)
	}
	in, err := archive.Read(q.Archive)
	if err != nil {
		return contract.None{}, contract.Because(contract.Invalid, err)
	}
	if in.Rack != nil {
		return contract.None{}, contract.Refuse(contract.Invalid, "This file holds one rack, not everything.")
	}
	moved := a.restored(in.Pictures)
	for id, p := range in.Racks {
		p.Definitions = repictured(p.Definitions, moved)
		in.Racks[id] = p
	}
	if in.Locked != nil {
		in.Locked.Definitions = repictured(in.Locked.Definitions, moved)
	}
	if err := a.lighten(&in.Everything); err != nil {
		return contract.None{}, err
	}
	if err := a.ports.Versions.ReplaceAll(in.Everything); err != nil {
		return contract.None{}, classifyPlanning(err)
	}
	return contract.None{}, nil
}

func (a App) UndoOpening(context.Context, contract.None) (contract.None, error) {
	if a.ports.Versions == nil {
		return contract.None{}, unsupported(noVersions)
	}
	if err := a.ports.Versions.PutBack(); err != nil {
		return contract.None{}, classifyPlanning(err)
	}
	return contract.None{}, nil
}

// lighten leaves out of every rack what the library holds for it.
func (a App) lighten(all *planning.Everything) (err error) {
	for id, p := range all.Racks {
		if all.Racks[id], err = a.followed(p); err != nil {
			return err
		}
	}
	if all.Locked != nil {
		light, err := a.followed(*all.Locked)
		all.Locked = &light
		return err
	}
	return nil
}

func racksOf(all *planning.Everything) []project.Project {
	racks := slices.Collect(maps.Values(all.Racks))
	if all.Locked != nil {
		racks = append(racks, *all.Locked)
	}
	return racks
}

func faces(d project.Definition) []*project.Asset {
	assets := []*project.Asset{d.PanelAsset}
	for _, v := range d.Variants {
		assets = append(assets, v.PanelAsset)
	}
	return slices.DeleteFunc(assets, func(a *project.Asset) bool { return a == nil || a.Path == "" })
}

func picturesOf(definitions []project.Definition) []string {
	paths := []string{}
	for _, d := range definitions {
		for _, asset := range faces(d) {
			paths = append(paths, asset.Path)
		}
	}
	return paths
}

// repictured are the modules with their pictures under the names they are kept by now.
func repictured(definitions []project.Definition, moved map[string]string) []project.Definition {
	renamed := func(asset *project.Asset) *project.Asset {
		if asset == nil || moved[asset.Path] == "" || moved[asset.Path] == asset.Path {
			return asset
		}
		changed := *asset
		changed.Path = moved[asset.Path]
		return &changed
	}
	out := slices.Clone(definitions)
	for i := range out {
		out[i].PanelAsset = renamed(out[i].PanelAsset)
		if len(out[i].Variants) > 0 {
			out[i].Variants = slices.Clone(out[i].Variants)
			for j := range out[i].Variants {
				out[i].Variants[j].PanelAsset = renamed(out[i].Variants[j].PanelAsset)
			}
		}
	}
	return out
}
