package contract

import (
	"context"
	"reflect"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/modulebundle"
	"github.com/devboy/stellwerk/internal/panelimage"
)

const (
	// The methods are spelled out so that the contract does not depend on net/http.
	get, put, post = "GET", "PUT", "POST"
	MaxPayload     = 16 << 20
	// VersionPath precedes the path of an operation on a version instead of the current rack.
	VersionPath = "planning/versions/{rack}/"
)

// Operation is one entry of the definition: an operation of API and how it travels over HTTP.
type Operation struct {
	Name   string
	Method string
	// Path is relative to /api/.
	Path string
	// Created answers 201 instead of 200.
	Created bool
	// Changes says that it changes racks or versions, which other windows then have to hear of.
	Changes bool
	// OnComputer says that it works with the user's own computer, which a page without a server can't.
	OnComputer bool
	// Limit is the largest accepted request body in bytes.
	Limit    int64
	Request  reflect.Type
	Response reflect.Type
	// Call runs the operation on a pointer to its request.
	Call func(context.Context, API, any) (any, error)
}

// PerRack reports whether the operation is also served for every version.
func (o Operation) PerRack() bool {
	_, ok := o.Request.FieldByName("Rack")
	return ok
}

func operation[Q, R any](name, method, path string, limit int64, call func(API, context.Context, Q) (R, error)) Operation {
	return Operation{
		Name: name, Method: method, Path: path, Limit: limit, Request: reflect.TypeFor[Q](), Response: reflect.TypeFor[R](),
		Call: func(ctx context.Context, api API, request any) (any, error) { return call(api, ctx, *request.(*Q)) },
	}
}

func (o Operation) created() Operation {
	o.Created = true
	return o
}

func (o Operation) changes() Operation {
	o.Changes = true
	return o
}

func (o Operation) onComputer() Operation {
	o.OnComputer = true
	return o
}

// MaxPageBytes is the largest share page.
const MaxPageBytes = 96 << 20

// Operations is the definition of the contract.
var Operations = []Operation{
	operation("loadRack", get, "project", 0, API.LoadRack),
	operation("saveRack", put, "project", MaxPayload, API.SaveRack).changes(),
	operation("exportRack", get, "export", 0, API.ExportRack),
	operation("loadLibrary", get, "library", 0, API.LoadLibrary),
	operation("loadModules", post, "library/modules", 1<<20, API.LoadModules),
	operation("previewRackSheet", post, "modulargrid/rack/preview", MaxPayload, API.PreviewRackSheet),
	operation("buildRackSheet", post, "modulargrid/rack/build", MaxPayload, API.BuildRackSheet),
	operation("standInUpgrades", get, "modulargrid/upgrades", 0, API.StandInUpgrades),
	operation("exportModules", post, "module-bundle/export", MaxPayload, API.ExportModules),
	operation("previewModules", post, "module-bundle/import/preview", modulebundle.MaxBundleBytes+1<<20, API.PreviewModules),
	operation("importModules", post, "module-bundle/import/apply", modulebundle.MaxBundleBytes+1<<20, API.ImportModules).changes(),
	operation("addPicture", post, "panel-assets", panelimage.MaxBytes+64<<10, API.AddPicture).created(),
	operation("addPreparedPicture", post, "panel-assets/canonical-png", panelimage.MaxCanonicalBytes, API.AddPreparedPicture).created(),
	operation("loadPlanning", get, "planning", 0, API.LoadPlanning),
	operation("savePlanning", put, "planning", MaxPayload, API.SavePlanning).changes(),
	operation("addVersion", post, "planning/versions", MaxPayload, API.AddVersion).created().changes(),
	operation("restorePlanning", post, "planning/restore", MaxPayload, API.RestorePlanning).changes(),
	operation("loadLockedRack", get, "planning/locked/project", 0, API.LoadLockedRack),
	operation("loadDesks", get, "desks", 0, API.LoadDesks),
	operation("changeDesk", post, "desks/change", 4<<20, API.ChangeDesk).changes(),
	operation("loadGear", get, "gear", 0, API.LoadGear),
	operation("loadExamples", get, "examples", 0, API.LoadExamples),
	operation("loadExample", post, "examples/file", MaxPayload, API.LoadExample),
	operation("makeLink", post, "link", MaxPayload, API.MakeLink),
	operation("readLink", post, "link/read", 1<<20, API.ReadLink),
	operation("writePage", post, "share/page", MaxPageBytes+1<<20, API.WritePage).created().onComputer(),
	operation("revealPage", post, "share/reveal", MaxPayload, API.RevealPage).onComputer(),
	operation("packPage", post, "share/download", MaxPageBytes+1<<20, API.PackPage),
	operation("saveEverything", get, "everything", 0, API.SaveEverything),
	operation("openEverything", post, "everything", archive.MaxBytes+1<<20, API.OpenEverything).changes(),
	operation("undoOpening", post, "everything/undo", MaxPayload, API.UndoOpening).changes(),
	operation("identifyFile", post, "file", archive.MaxBytes+1<<20, API.IdentifyFile),
	operation("saveRackFile", post, "rack-file", MaxPayload, API.SaveRackFile),
	operation("readRackFile", post, "rack-file/read", archive.MaxBytes+1<<20, API.ReadRackFile),
	operation("openRackFile", post, "rack-file/open", archive.MaxBytes+1<<20, API.OpenRackFile).changes(),
	operation("noteRackFile", post, "rack-file/note", archive.MaxBytes+1<<20, API.NoteRackFile),
	operation("restatePassport", post, "passport", MaxPayload, API.RestatePassport),
	operation("saveDeskFile", post, "desk-file", 1<<20, API.SaveDeskFile),
}
