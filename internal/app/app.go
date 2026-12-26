// Package app carries out the contract over the places a composition gives it. What it is not given, it says it cannot do.
package app

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"slices"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/modulebundle"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// Rack is one stored rack. *project.Service and planning.Document are racks.
type Rack interface {
	Snapshot() (project.Project, []string, string, error)
	SaveIfMatch(project.Project, string) ([]string, string, error)
	ImportYAMLIfMatch([]byte, string) ([]string, project.Project, string, error)
	ExportYAML() ([]byte, error)
}

// Versions is the planning of a rack. *planning.Store is one.
type Versions interface {
	Snapshot() (planning.PlanningWorkspace, string, error)
	Replace(planning.PlanningWorkspace, string) (planning.PlanningWorkspace, string, error)
	Copy(fromID, name, revision string) (planning.PlanningWorkspace, string, error)
	Empty(fromID, name, revision string, in *project.Case) (planning.PlanningWorkspace, string, error)
	Restore() (planning.PlanningWorkspace, string, error)
	AsLocked() (project.Project, error)
	Import(name, revision string, content project.Project) (planning.PlanningWorkspace, string, error)
	Everything() (planning.Everything, error)
	ReplaceAll(planning.Everything) error
	PutBack() error
}

// Pictures keeps panel pictures. Read gives any picture a module may refer to; Restore keeps one that was stored before.
type Pictures interface {
	modulebundle.Registrar
	Read(path string) ([]byte, error)
	Restore(data []byte) (string, error)
}

// Pages writes share pages.
type Pages interface {
	Write(order contract.PageOrder, files contract.Parts, shown project.Project) (contract.Page, error)
	Reveal(folder string) error
}

// Ports are the places the app works on. Rack is required; the others may be left out.
type Ports struct {
	// Rack finds a stored rack; "" is the current one.
	Rack     func(id string) (Rack, error)
	Versions Versions
	Pictures Pictures
	Pages    Pages
	// Published are the modules the public page has; a link carries the others along.
	Published library.Library
}

// App implements contract.API.
type App struct{ ports Ports }

var _ contract.API = App{}

func New(ports Ports) App { return App{ports} }

const (
	noVersions = "Racks and saved patches are not available here."
	noPictures = "Module pictures and module files are not available here."
	noPages    = "Share pages can't be written to a folder here."
)

func unsupported(message string) error { return contract.Refuse(contract.Unsupported, message) }

func (a App) rack(id string) (Rack, error) {
	if id == planning.RackID {
		id = ""
	}
	if id != "" && a.ports.Versions == nil {
		return nil, unsupported(noVersions)
	}
	rack, err := a.ports.Rack(id)
	if err != nil {
		return nil, classify(err)
	}
	return rack, nil
}

// edited is the rack a write is for, if it is the one the edit was made in.
func (a App) edited(id, madeIn, revision string) (Rack, error) {
	written := id
	if written == "" {
		written = planning.RackID
	}
	if madeIn != "" && madeIn != written {
		return nil, contract.Refuse(contract.Elsewhere, "This change was made in another rack.")
	}
	return a.rack(id)
}

func (a App) LoadRack(_ context.Context, q contract.RackQuery) (contract.RackState, error) {
	rack, err := a.rack(q.Rack)
	if err != nil {
		return contract.RackState{}, err
	}
	p, warnings, revision, err := rack.Snapshot()
	if err != nil {
		return contract.RackState{}, classify(err)
	}
	return contract.RackState{Project: p, Warnings: warnings, Revision: revision}, nil
}

func (a App) SaveRack(_ context.Context, q contract.RackSave) (contract.RackState, error) {
	rack, err := a.edited(q.Rack, q.MadeIn, q.Revision)
	if err != nil {
		return contract.RackState{}, err
	}
	warnings, revision, err := rack.SaveIfMatch(q.Project, q.Revision)
	if err != nil {
		return contract.RackState{}, classify(err)
	}
	return contract.RackState{Project: q.Project, Warnings: warnings, Revision: revision}, nil
}

func (a App) ImportRack(_ context.Context, q contract.RackImport) (contract.RackState, error) {
	rack, err := a.edited(q.Rack, q.MadeIn, q.Revision)
	if err != nil {
		return contract.RackState{}, err
	}
	warnings, p, revision, err := rack.ImportYAMLIfMatch(q.YAML, q.Revision)
	if err != nil {
		return contract.RackState{}, classify(err)
	}
	return contract.RackState{Project: p, Warnings: warnings, Revision: revision}, nil
}

func (a App) ExportRack(_ context.Context, q contract.RackQuery) (contract.File, error) {
	rack, err := a.rack(q.Rack)
	if err != nil {
		return contract.File{}, err
	}
	data, err := rack.ExportYAML()
	if err != nil {
		return contract.File{}, classify(err)
	}
	return contract.File{Name: "stellwerk-project.yaml", MediaType: "application/yaml; charset=utf-8", Content: data}, nil
}

func (a App) PreviewModuleCSV(_ context.Context, q contract.CSVUpload) (contract.ModuleDrafts, error) {
	drafts, err := modulargridcsv.Parse(q.CSV)
	if err != nil {
		refused := contract.Because(contract.Invalid, err)
		var conflict *modulargridcsv.ConflictError
		if errors.As(err, &conflict) {
			refused.Conflicts = []contract.CSVConflict{{ModuleID: conflict.ModuleID, Rows: conflict.Rows, Fields: conflict.Fields}}
		}
		return contract.ModuleDrafts{}, refused
	}
	return contract.ModuleDrafts{Modules: drafts}, nil
}

func (a App) ExportModules(_ context.Context, q contract.ModuleExport) (contract.File, error) {
	rack, err := a.rack(q.Rack)
	if err != nil {
		return contract.File{}, err
	}
	if a.ports.Pictures == nil {
		return contract.File{}, unsupported(noPictures)
	}
	p, _, _, err := rack.Snapshot()
	if err != nil {
		return contract.File{}, classify(err)
	}
	data, err := modulebundle.Export(p, q.DefinitionIDs, a.ports.Pictures.Read)
	if err != nil {
		return contract.File{}, contract.Because(contract.Invalid, err)
	}
	return contract.File{Name: "stellwerk-module-bundle.zip", MediaType: "application/zip", Content: data}, nil
}

func (a App) PreviewModules(_ context.Context, q contract.BundleUpload) (modulebundle.BundlePreview, error) {
	decoded, err := modulebundle.Decode(q.Bundle)
	if err != nil {
		return modulebundle.BundlePreview{}, contract.Because(contract.Invalid, err)
	}
	return decoded.Preview, nil
}

func (a App) ImportModules(_ context.Context, q contract.ModuleImport) (contract.ImportedModules, error) {
	none := contract.ImportedModules{}
	rack, err := a.edited(q.Rack, q.MadeIn, q.Revision)
	if err != nil {
		return none, err
	}
	if a.ports.Pictures == nil {
		return none, unsupported(noPictures)
	}
	decoded, err := modulebundle.Decode(q.Bundle)
	if err != nil {
		return none, contract.Because(contract.Invalid, err)
	}
	existing, _, revision, err := rack.Snapshot()
	if err != nil {
		return none, classify(err)
	}
	if revision != q.Revision {
		return none, classify(&project.RevisionConflictError{})
	}
	next, err := withModules(existing, decoded, q.Choices, a.ports.Pictures)
	if err != nil {
		return none, contract.Because(contract.Invalid, err)
	}
	_, revision, err = rack.SaveIfMatch(next, q.Revision)
	if err != nil {
		return none, classify(err)
	}
	return contract.ImportedModules{Project: next, Revision: revision}, nil
}

// withModules adds the modules of a bundle as the user chose. Pictures are only kept once every choice holds.
func withModules(existing project.Project, decoded *modulebundle.Decoded, choices []contract.ModuleChoice, pictures modulebundle.Registrar) (project.Project, error) {
	if len(choices) != len(decoded.Definitions) {
		return existing, errors.New("every imported definition requires an explicit choice")
	}
	existing.Definitions = append([]project.Definition(nil), existing.Definitions...)
	chosen := make(map[string]contract.ModuleChoice, len(choices))
	for _, c := range choices {
		if c.DefinitionID == "" || chosen[c.DefinitionID].DefinitionID != "" {
			return existing, errors.New("duplicate or empty definition choice")
		}
		if !slices.Contains(c.Mode.Values(), c.Mode) {
			return existing, errors.New("choice mode must be create or update")
		}
		chosen[c.DefinitionID] = c
	}
	at := make(map[string]int, len(existing.Definitions))
	for i, d := range existing.Definitions {
		at[d.ID] = i
	}
	targets := make(map[string]bool, len(decoded.Definitions))
	for _, d := range decoded.Definitions {
		c := chosen[d.ID]
		if c.TargetID == "" {
			return existing, errors.New("targetId is required for create and update choices")
		}
		if targets[c.TargetID] {
			return existing, fmt.Errorf("multiple choices target %s", c.TargetID)
		}
		targets[c.TargetID] = true
		_, exists := at[c.TargetID]
		if c.Mode == contract.ChoiceCreate && exists {
			return existing, fmt.Errorf("create target %s already exists", c.TargetID)
		}
		if c.Mode == contract.ChoiceUpdate && !exists {
			return existing, fmt.Errorf("update target %s does not exist or is missing", c.TargetID)
		}
		d.ID = c.TargetID
		if err := project.ValidateDefinition(d); err != nil {
			return existing, err
		}
	}
	definitions, err := modulebundle.RegisterAssets(decoded, pictures)
	if err != nil {
		return existing, err
	}
	for _, d := range definitions {
		c := chosen[d.ID]
		d.ID = c.TargetID
		if c.Mode == contract.ChoiceCreate {
			existing.Definitions = append(existing.Definitions, d)
		} else {
			existing.Definitions[at[c.TargetID]] = d
		}
	}
	_, err = project.Validate(existing)
	return existing, err
}

func (a App) AddPicture(_ context.Context, q contract.PictureUpload) (contract.Picture, error) {
	if a.ports.Pictures == nil {
		return contract.Picture{}, unsupported(noPictures)
	}
	path, err := a.ports.Pictures.Register(q.Image)
	return picture(path, err)
}

func (a App) AddPreparedPicture(_ context.Context, q contract.PreparedPicture) (contract.Picture, error) {
	if a.ports.Pictures == nil {
		return contract.Picture{}, unsupported(noPictures)
	}
	if len(q.PNG) == 0 {
		return contract.Picture{}, contract.Refuse(contract.Malformed, "PNG body is required")
	}
	path, _, err := a.ports.Pictures.RegisterCanonicalPNG(q.PNG)
	return picture(path, err)
}

func picture(path string, err error) (contract.Picture, error) {
	if errors.Is(err, fs.ErrPermission) {
		return contract.Picture{}, &contract.Error{Kind: contract.Storage, Message: "The picture could not be saved.", Cause: err}
	}
	if err != nil {
		return contract.Picture{}, contract.Because(contract.Invalid, err)
	}
	return contract.Picture{Path: path}, nil
}

func (a App) LoadPlanning(context.Context, contract.None) (contract.PlanningState, error) {
	if a.ports.Versions == nil {
		return contract.PlanningState{}, unsupported(noVersions)
	}
	return planned(a.ports.Versions.Snapshot())
}

func (a App) SavePlanning(_ context.Context, q contract.PlanningSave) (contract.PlanningState, error) {
	if a.ports.Versions == nil {
		return contract.PlanningState{}, unsupported(noVersions)
	}
	return planned(a.ports.Versions.Replace(q.Workspace, q.Revision))
}

func (a App) AddVersion(_ context.Context, q contract.VersionCopy) (contract.PlanningState, error) {
	if a.ports.Versions == nil {
		return contract.PlanningState{}, unsupported(noVersions)
	}
	switch {
	case q.Link != "":
		linked, _, err := a.linked(q.Link)
		if err != nil {
			return contract.PlanningState{}, err
		}
		return planned(a.ports.Versions.Import(q.Name, q.Revision, linked))
	case q.YAML != "":
		opened, err := project.DecodeYAML([]byte(q.YAML))
		if err != nil {
			return contract.PlanningState{}, contract.Because(contract.Invalid, err)
		}
		return planned(a.ports.Versions.Import(q.Name, q.Revision, opened))
	case q.Empty:
		return planned(a.ports.Versions.Empty(q.FromID, q.Name, q.Revision, q.Case))
	}
	return planned(a.ports.Versions.Copy(q.FromID, q.Name, q.Revision))
}

func (a App) RestorePlanning(context.Context, contract.None) (contract.PlanningState, error) {
	if a.ports.Versions == nil {
		return contract.PlanningState{}, unsupported(noVersions)
	}
	return planned(a.ports.Versions.Restore())
}

func (a App) LoadLockedRack(context.Context, contract.None) (contract.RackState, error) {
	if a.ports.Versions == nil {
		return contract.RackState{}, unsupported(noVersions)
	}
	p, err := a.ports.Versions.AsLocked()
	if err != nil {
		return contract.RackState{}, classifyPlanning(err)
	}
	return contract.RackState{Project: p, Warnings: []string{}}, nil
}

func planned(workspace planning.PlanningWorkspace, revision string, err error) (contract.PlanningState, error) {
	if err != nil {
		return contract.PlanningState{}, classifyPlanning(err)
	}
	return contract.PlanningState{Workspace: workspace, Revision: revision}, nil
}
