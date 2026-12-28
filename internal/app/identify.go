package app

import (
	"archive/zip"
	"bytes"
	"cmp"
	"context"
	"errors"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/modulebundle"
	"github.com/devboy/stellwerk/internal/project"
)

// IdentifyFile says what a file is, by what is in it: its name and ending say nothing. Nothing is kept of it.
func (a App) IdentifyFile(_ context.Context, q contract.FileUpload) (contract.FileIdentity, error) {
	switch {
	case bytes.HasPrefix(q.File, []byte("PK")):
		return a.identifyZip(q.File), nil
	case bytes.HasPrefix(q.File, []byte("\x89PNG")), bytes.HasPrefix(q.File, []byte("\xff\xd8\xff")):
		return contract.FileIdentity{Kind: contract.FoundPicture}, nil
	case !utf8.Valid(q.File):
		return contract.FileIdentity{Kind: contract.FoundUnknown}, nil
	}
	return identifyText(q.File), nil
}

func (a App) identifyZip(data []byte) contract.FileIdentity {
	zipped, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return contract.FileIdentity{Kind: contract.FoundBroken}
	}
	holds := func(name string) bool {
		return slices.ContainsFunc(zipped.File, func(f *zip.File) bool { return f.Name == name })
	}
	switch {
	case holds(archive.Manifest):
		return a.identifyOwn(data)
	case holds(modulebundle.ManifestPath):
		decoded, err := modulebundle.Decode(data)
		if err != nil {
			return contract.FileIdentity{Kind: contract.FoundBroken}
		}
		return contract.FileIdentity{Kind: contract.FoundModules, Modules: len(decoded.Definitions)}
	}
	return contract.FileIdentity{Kind: contract.FoundUnknown}
}

// identifyOwn counts what a file holds that Stellwerk saved.
func (a App) identifyOwn(data []byte) contract.FileIdentity {
	file, err := archive.Read(data)
	switch {
	case errors.Is(err, archive.ErrNewer):
		return contract.FileIdentity{Kind: contract.FoundNewer}
	case err != nil:
		return contract.FileIdentity{Kind: contract.FoundBroken}
	}
	found := contract.FileIdentity{Kind: contract.Found(file.Kind), SavedAt: file.SavedAt}
	switch file.Kind {
	case archive.KindRack:
		found.Name, found.Modules = file.Rack.Name, len(file.Rack.Project.Instances)
	case archive.KindDesk:
		if a.ports.Gear != nil && a.knows(file.Table.Desk) != nil {
			return contract.FileIdentity{Kind: contract.FoundNewer}
		}
		// A desk goes by its own name, or else by its racks.
		names := []string{}
		for _, thing := range file.Table.Desk.Things {
			if thing.Gear != "" {
				found.Devices++
			} else {
				names = append(names, file.Table.Racks[thing.Rack].Name)
			}
		}
		found.Name, found.Racks = cmp.Or(file.Table.Desk.Name, strings.Join(names, " and ")), len(names)
	case archive.KindEverything:
		for _, version := range file.Workspace.Versions {
			if version.DeletedAt == "" {
				found.Racks++
			}
		}
	}
	return found
}

func identifyText(data []byte) contract.FileIdentity {
	p, err := project.DecodeYAML(data)
	if err == nil {
		_, err = project.Validate(p)
	}
	if err == nil {
		return contract.FileIdentity{Kind: contract.FoundProject, Name: p.Name, Modules: len(p.Instances)}
	}
	switch lines, err := modulargridcsv.Read(data); {
	case err == nil:
		return contract.FileIdentity{Kind: contract.FoundModularGrid, Modules: len(lines)}
	case errors.Is(err, modulargridcsv.ErrDamaged):
		return contract.FileIdentity{Kind: contract.FoundBroken}
	}
	// A project file that does not read any more is still recognisably one.
	if bytes.Contains(data, []byte("definitions")) && bytes.Contains(data, []byte("instances")) {
		return contract.FileIdentity{Kind: contract.FoundBroken}
	}
	return contract.FileIdentity{Kind: contract.FoundUnknown}
}
