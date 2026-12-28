// Package app carries out the contract over the places a composition gives it. What it is not given, it says it cannot do.
package app

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"slices"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/modulebundle"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// Rack is one stored rack. *project.Service and planning.Document are racks.
type Rack interface {
	Snapshot() (project.Project, []string, string, error)
	SaveIfMatch(project.Project, string) ([]string, string, error)
	SaveAdapted(p, sent project.Project, etag string) ([]string, string, error)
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
	Build(fromID, name, revision string, build func(base project.Project) (project.Project, error)) (planning.PlanningWorkspace, string, error)
	Everything() (planning.Everything, error)
	ReplaceAll(planning.Everything) error
	PutBack() error
	Receive(wanted, origin, revision string, content project.Project, passport planning.Passport) (planning.PlanningWorkspace, string, error)
	HandOver(versionID string, leaving func(project.Project) (project.Project, string, error)) (planning.RackVersion, project.Project, planning.Passport, error)
	Arrived(versionID string, arrived planning.Passport) ([]string, error)
	Restate(versionID string, states []string, present bool) error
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

// Desks keeps desks. *desk.Store is one.
type Desks interface {
	All() (desks []desk.Desk, damaged []string, err error)
	// Kept are those worth handing on.
	Kept() ([]desk.Desk, error)
	Change(desk.DeskChange, desk.Judge) (next desk.Desk, back []desk.DeskOp, err error)
}

// Ports are the places the app works on. Rack is required; the others may be left out.
type Ports struct {
	// Rack finds a stored rack; "" is the current one.
	Rack     func(id string) (Rack, error)
	Versions Versions
	Pictures Pictures
	Pages    Pages
	// Library is the public library. A rack holds only those of its modules it uses or has changed, and a link carries
	// those the library does not have.
	Library  library.Catalog
	Desks    Desks
	Gear     gear.Catalog
	Examples *example.Shipped
}

// App implements contract.API.
type App struct{ ports Ports }

var _ contract.API = App{}

func New(ports Ports) App { return App{ports} }

const (
	noLibrary  = "The module library is not available here."
	noVersions = "Racks and saved patches are not available here."
	noPictures = "Module pictures and module files are not available here."
	noDesks    = "Desks are not available here."
	noGear     = "Gear is not available here."
	noExamples = "Examples are not available here."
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

// followed is a rack as it is handed out and kept: following the library, without the modules it holds for the rack.
func (a App) followed(p project.Project) (project.Project, error) {
	if a.ports.Library == nil {
		return p, nil
	}
	now, err := library.Follow(p, a.ports.Library)
	if err != nil {
		return p, classify(err)
	}
	return now, nil
}

// published are those of these modules that the library has.
func (a App) published(ids []string) (library.Library, error) {
	if a.ports.Library == nil {
		return nil, nil
	}
	found, err := a.ports.Library.Modules(ids)
	var missing *library.Unavailable
	if errors.As(err, &missing) {
		return found, contract.Refuse(contract.Storage, missing.Problem)
	}
	if err != nil {
		return nil, classify(err)
	}
	return found, nil
}

// withLibrary is the project with those of these modules added that it does not hold and the library has.
func (a App) withLibrary(p project.Project, ids []string) (project.Project, error) {
	held := make(map[string]bool, len(p.Definitions))
	for _, d := range p.Definitions {
		held[d.ID] = true
	}
	found, err := a.published(slices.DeleteFunc(slices.Clone(ids), func(id string) bool { return held[id] }))
	if len(found) > 0 {
		p.Definitions = append(slices.Clip(p.Definitions), found...)
	}
	return p, err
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
	return contract.RackState{Name: a.nameOf(q.Rack, p), Project: unnamed(p), Warnings: warnings, Revision: revision}, nil
}

func (a App) SaveRack(_ context.Context, q contract.RackSave) (contract.RackState, error) {
	rack, err := a.edited(q.Rack, q.MadeIn, q.Revision)
	if err != nil {
		return contract.RackState{}, err
	}
	stored, _, _, err := rack.Snapshot()
	if err != nil {
		return contract.RackState{}, classify(err)
	}
	q.Project.Name = a.nameOf(q.Rack, stored)
	// What is saved may be a step taken back, from before the library was what it is now.
	p, err := a.followed(q.Project)
	if err != nil {
		return contract.RackState{}, err
	}
	warnings, revision, err := rack.SaveAdapted(p, q.Project, q.Revision)
	if err != nil {
		return contract.RackState{}, classify(err)
	}
	return contract.RackState{Name: p.Name, Project: unnamed(p), Warnings: warnings, Revision: revision}, nil
}

func (a App) ExportRack(_ context.Context, q contract.RackQuery) (contract.File, error) {
	p, err := a.handedOut(q.Rack)
	if err != nil {
		return contract.File{}, err
	}
	data, err := project.EncodeYAML(p)
	if err != nil {
		return contract.File{}, classify(err)
	}
	return contract.File{Name: "stellwerk-project.yaml", MediaType: "application/yaml; charset=utf-8", Content: data}, nil
}

func (a App) LoadLibrary(context.Context, contract.None) (contract.LibraryIndex, error) {
	if a.ports.Library == nil {
		return contract.LibraryIndex{}, unsupported(noLibrary)
	}
	entries, err := a.ports.Library.Index()
	if err != nil {
		return contract.LibraryIndex{}, classify(err)
	}
	return contract.LibraryIndex{Modules: entries}, nil
}

func (a App) LoadModules(_ context.Context, q contract.ModuleQuery) (contract.LibraryModules, error) {
	if a.ports.Library == nil {
		return contract.LibraryModules{}, unsupported(noLibrary)
	}
	modules, err := a.published(q.IDs)
	return contract.LibraryModules{Modules: modules}, err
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
	// Without a choice it is every module there is to see: those of the rack and those of the library.
	wanted := q.DefinitionIDs
	if len(wanted) == 0 && a.ports.Library != nil {
		entries, err := a.ports.Library.Index()
		if err != nil {
			return contract.File{}, classify(err)
		}
		for _, e := range entries {
			wanted = append(wanted, e.ID)
		}
	}
	p, err = a.withLibrary(p, wanted)
	if err != nil {
		return contract.File{}, err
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
	// A module of the library can be replaced, and none of its names can be taken by another.
	targets := make([]string, len(q.Choices))
	for i, c := range q.Choices {
		targets[i] = c.TargetID
	}
	existing, err = a.withLibrary(existing, targets)
	if err != nil {
		return none, err
	}
	next, err := withModules(existing, decoded, q.Choices, a.ports.Pictures)
	if err != nil {
		return none, contract.Because(contract.Invalid, err)
	}
	next, err = a.followed(next)
	if err != nil {
		return none, err
	}
	_, revision, err = rack.SaveIfMatch(next, q.Revision)
	if err != nil {
		return none, classify(err)
	}
	return contract.ImportedModules{Project: unnamed(next), Revision: revision}, nil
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
		linked, err := a.linked(q.Link, q.Member)
		if err != nil {
			return contract.PlanningState{}, err
		}
		if linked.Project == nil {
			return contract.PlanningState{}, contract.Refuse(contract.Invalid, "The link has no rack.")
		}
		return planned(a.ports.Versions.Import(q.Name, q.Revision, *linked.Project))
	case q.YAML != "":
		opened, err := project.DecodeYAML([]byte(q.YAML))
		if err != nil {
			return contract.PlanningState{}, contract.Because(contract.Invalid, err)
		}
		opened, err = a.followed(opened)
		if err != nil {
			return contract.PlanningState{}, err
		}
		return planned(a.ports.Versions.Import(q.Name, q.Revision, opened))
	case q.CSV != "":
		return a.importRack(q)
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
	p, err = a.followed(p)
	return contract.RackState{Name: a.nameOfLocked(), Project: unnamed(p), Warnings: []string{}}, err
}

func planned(workspace planning.PlanningWorkspace, revision string, err error) (contract.PlanningState, error) {
	if err != nil {
		return contract.PlanningState{}, classifyPlanning(err)
	}
	return contract.PlanningState{Workspace: workspace, Revision: revision}, nil
}
