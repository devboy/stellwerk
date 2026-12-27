// Package contract is everything the app needs from outside: the operations with their requests, answers and errors.
// The HTTP routes, the browser bridge and the TypeScript client all follow from this one definition.
package contract

import (
	"context"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/modulebundle"
)

// Racks loads and saves the current rack and every version of it.
type Racks interface {
	LoadRack(context.Context, RackQuery) (RackState, error)
	SaveRack(context.Context, RackSave) (RackState, error)
	ExportRack(context.Context, RackQuery) (File, error)
}

// Library reads the public library, which no rack holds as a whole.
type Library interface {
	LoadLibrary(context.Context, None) (LibraryIndex, error)
	LoadModules(context.Context, ModuleQuery) (LibraryModules, error)
}

// Modules brings modules and their pictures into the library and out of it.
type Modules interface {
	// PreviewRackSheet reads a rack as ModularGrid exports it, without saving anything.
	PreviewRackSheet(context.Context, RackSheetUpload) (modulargridcsv.Sheet, error)
	// BuildRackSheet gives the rack that an import of the sheet would start, without saving it.
	BuildRackSheet(context.Context, RackSheetBuild) (RackPreview, error)
	StandInUpgrades(context.Context, RackQuery) (Upgrades, error)
	ExportModules(context.Context, ModuleExport) (File, error)
	PreviewModules(context.Context, BundleUpload) (modulebundle.BundlePreview, error)
	ImportModules(context.Context, ModuleImport) (ImportedModules, error)
	AddPicture(context.Context, PictureUpload) (Picture, error)
	AddPreparedPicture(context.Context, PreparedPicture) (Picture, error)
}

// Planning keeps the list of versions and saved patches.
type Planning interface {
	LoadPlanning(context.Context, None) (PlanningState, error)
	SavePlanning(context.Context, PlanningSave) (PlanningState, error)
	AddVersion(context.Context, VersionCopy) (PlanningState, error)
	RestorePlanning(context.Context, None) (PlanningState, error)
	LoadLockedRack(context.Context, None) (RackState, error)
}

// Desks keeps what stands on each desk and how it is wired. The racks themselves are under Racks.
type Desks interface {
	LoadDesks(context.Context, None) (DeskList, error)
	// ChangeDesk makes one step of the user; the first one on a desk makes the desk.
	ChangeDesk(context.Context, desk.DeskChange) (ChangedDesk, error)
}

// Gear reads the devices that can stand beside a rack.
type Gear interface {
	LoadGear(context.Context, None) (GearList, error)
}

// Examples gives the setups that Stellwerk ships.
type Examples interface {
	LoadExamples(context.Context, None) (ExampleList, error)
	// LoadExample gives one as a file with a rack or a desk, to be opened as every other.
	LoadExample(context.Context, ExampleQuery) (File, error)
}

// Sharing shows a rack to others: by a link that carries it, or by a page.
type Sharing interface {
	MakeLink(context.Context, LinkOrder) (Link, error)
	ReadLink(context.Context, LinkCode) (LinkedRack, error)
	// WritePage and RevealPage work with folders on the user's computer.
	WritePage(context.Context, PageRequest) (Page, error)
	RevealPage(context.Context, PageFolder) (None, error)
	// PackPage gives a page as one file, to be put on the web by hand.
	PackPage(context.Context, PageRequest) (File, error)
}

// Archives is the way out and back in for everything at once.
type Archives interface {
	SaveEverything(context.Context, None) (File, error)
	OpenEverything(context.Context, ArchiveUpload) (None, error)
	// UndoOpening brings back what was there before the last file was opened.
	UndoOpening(context.Context, None) (None, error)
}

// RackFiles hand a rack, or a desk of them, to somebody else and take theirs in.
type RackFiles interface {
	IdentifyFile(context.Context, FileUpload) (FileIdentity, error)
	SaveRackFile(context.Context, RackQuery) (File, error)
	ReadRackFile(context.Context, FileLook) (FileContent, error)
	OpenRackFile(context.Context, FileOpening) (PlanningState, error)
	NoteRackFile(context.Context, FileNote) (PassportStates, error)
	RestatePassport(context.Context, PassportChange) (None, error)
	// SaveDeskFile gives a desk with all its racks. Such a file is read rack by rack, by the operations above.
	SaveDeskFile(context.Context, DeskQuery) (File, error)
}

// API is the whole contract. Every operation fails with an *Error.
type API interface {
	Racks
	Library
	Modules
	Planning
	Desks
	Gear
	Examples
	Sharing
	Archives
	RackFiles
}
