package contract

import (
	"io"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// The `wire` tag says where a field travels over HTTP. A field without one is part of the JSON body.
//
//	rack      the path: /api/… for the current rack, /api/planning/versions/{rack}/… for a version
//	revision  If-Match in a request, where it is required, and ETag in a response
//	made-in   the X-Stellwerk-Version header
//	body      the field alone is the JSON body
//	raw,type  the field alone is the body, of this media type
//	part,name a part of a multipart form
//	parts     all further parts of a multipart form

// None is a request or response with nothing in it.
type None struct{}

// File is a file to be saved by the user.
type File struct {
	Name      string `json:"name"`
	MediaType string `json:"mediaType"`
	Content   []byte `json:"content"`
}

type RackQuery struct {
	Rack string `json:"rack,omitempty" wire:"rack"`
}

// RackState is a rack as it is stored, with the revision the next save has to name.
type RackState struct {
	// Name is what the list calls the rack. Project does not say it again.
	Name     string          `json:"name"`
	Project  project.Project `json:"project"`
	Warnings []string        `json:"warnings"`
	Revision string          `json:"-" wire:"revision"`
}

type RackSave struct {
	Rack     string `json:"rack,omitempty" wire:"rack"`
	Revision string `json:"revision" wire:"revision"`
	// MadeIn is the rack the edit was made in. A save for another one is refused.
	MadeIn  string          `json:"madeIn,omitempty" wire:"made-in"`
	Project project.Project `json:"project" wire:"body"`
}

// LibraryIndex lists the public library, as much of each module as a list and a search need.
type LibraryIndex struct {
	Modules []library.Entry `json:"modules"`
}

// ModuleQuery names modules of the public library.
type ModuleQuery struct {
	IDs []string `json:"ids"`
}

// LibraryModules are those of the modules asked for that the public library has, in full.
type LibraryModules struct {
	Modules []project.Definition `json:"modules"`
}

type RackSheetUpload struct {
	Rack string `json:"rack,omitempty" wire:"rack"`
	CSV  []byte `json:"csv" wire:"part,file"`
}

type RackSheetBuild struct {
	Rack    string                           `json:"rack,omitempty" wire:"rack"`
	CSV     string                           `json:"csv"`
	Case    project.Case                     `json:"case"`
	Choices map[string]modulargridcsv.Choice `json:"choices,omitempty"`
}

type RackPreview struct {
	Project project.Project `json:"project"`
}

// Upgrades are the plain panels of an imported rack that the library has a module for by now.
type Upgrades struct {
	Upgrades []modulargridcsv.Upgrade `json:"upgrades"`
}

type ModuleExport struct {
	Rack string `json:"rack,omitempty" wire:"rack"`
	// DefinitionIDs picks modules; none means all.
	DefinitionIDs []string `json:"definitionIds,omitempty"`
}

type BundleUpload struct {
	Bundle []byte `json:"bundle" wire:"part,bundle"`
}

// ChoiceMode says whether a module from a file is new here or takes the place of one.
type ChoiceMode string

const (
	ChoiceCreate ChoiceMode = "create"
	ChoiceUpdate ChoiceMode = "update"
)

func (ChoiceMode) Values() []ChoiceMode { return []ChoiceMode{ChoiceCreate, ChoiceUpdate} }

// ModuleChoice says what an imported module becomes.
type ModuleChoice struct {
	DefinitionID string     `json:"definitionId"`
	Mode         ChoiceMode `json:"mode"`
	TargetID     string     `json:"targetId,omitempty"`
}

type ModuleImport struct {
	Rack     string         `json:"rack,omitempty" wire:"rack"`
	Revision string         `json:"revision" wire:"revision"`
	MadeIn   string         `json:"madeIn,omitempty" wire:"made-in"`
	Bundle   []byte         `json:"bundle" wire:"part,bundle"`
	Choices  []ModuleChoice `json:"choices" wire:"part,choices"`
}

type ImportedModules struct {
	Project  project.Project `json:"project" wire:"body"`
	Revision string          `json:"-" wire:"revision"`
}

// PictureUpload is a PNG or JPEG as the user has it.
type PictureUpload struct {
	Image []byte `json:"image" wire:"part,image"`
}

// PreparedPicture is a PNG the app has straightened and cropped itself.
type PreparedPicture struct {
	PNG []byte `json:"png" wire:"raw,image/png"`
}

// Picture names a stored picture the way a module refers to it.
type Picture struct {
	Path string `json:"path"`
}

type PlanningState struct {
	Workspace planning.PlanningWorkspace `json:"workspace" wire:"body"`
	Revision  string                     `json:"-" wire:"revision"`
}

// DeskState is a desk with the revision the next change has to be based on.
type DeskState struct {
	Desk     desk.Desk `json:"desk"`
	Revision string    `json:"revision"`
}

type DeskList struct {
	Desks []DeskState `json:"desks"`
	// Damaged are the ids of desks that are kept but cannot be read.
	Damaged []string `json:"damaged"`
}

// ChangedDesk is a desk after a change. Back are the operations that lead back to the state before.
type ChangedDesk struct {
	Desk     desk.Desk     `json:"desk"`
	Revision string        `json:"revision"`
	Back     []desk.DeskOp `json:"back"`
}

type GearList struct {
	Gear []gear.Gear `json:"gear"`
}

// Example is a setup that Stellwerk ships, as a list shows it.
type Example struct {
	Name        string `json:"name"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Racks       int    `json:"racks"`
	Modules     int    `json:"modules"`
	Devices     int    `json:"devices"`
	// IsDefault marks the one a new user begins with.
	IsDefault bool `json:"isDefault,omitempty"`
	// Link is what shows it as a link does: the part of an address behind "#r=".
	Link string `json:"link"`
}

type ExampleList struct {
	Examples []Example `json:"examples"`
}

type ExampleQuery struct {
	Name string `json:"name"`
}

type PlanningSave struct {
	Revision  string                     `json:"revision" wire:"revision"`
	Workspace planning.PlanningWorkspace `json:"workspace" wire:"body"`
}

type VersionCopy struct {
	Revision string `json:"revision" wire:"revision"`
	FromID   string `json:"fromId"`
	Name     string `json:"name"`
	// Empty leaves out all modules and cables: a new rack.
	Empty bool `json:"empty,omitempty"`
	// Case is what a new rack stands in; without one, the case of the rack it starts from.
	Case *project.Case `json:"case,omitempty"`
	// YAML is the text of a project file; the new rack then holds its project. Without a name it is called like that.
	YAML string `json:"yaml,omitempty"`
	// CSV is a rack as ModularGrid exports it; the new rack holds its modules in Case, as Choices say where the file
	// leaves a doubt. It starts from the rack FromID.
	CSV     string                           `json:"csv,omitempty"`
	Choices map[string]modulargridcsv.Choice `json:"choices,omitempty"`
	// Link is the code of a share link; the new version then holds its rack, and FromID is not used.
	Link string `json:"link,omitempty"`
	// Member is which rack of the link of a desk is meant.
	Member string `json:"member,omitempty"`
}

// LinkOrder asks for a link to a rack.
type LinkOrder struct {
	Rack string `json:"rack,omitempty" wire:"rack"`
	// Desk is the id of a desk; its link then carries it with all its racks, and Rack is not used.
	Desk string `json:"desk,omitempty" wire:"desk"`
	// Notes on modules, cables and tags travel only if asked for.
	Notes bool `json:"notes"`
}

// Link is a rack as the part of an address behind "#r=".
type Link struct {
	Code string `json:"code"`
	// StandIns are the modules that the public page does not have. They travel as blanks of their width with the jacks
	// that have a cable.
	StandIns []string `json:"standIns"`
}

type LinkCode struct {
	Code string `json:"code"`
}

// LinkedRack is the rack of a link, to look at. It is not stored.
type LinkedRack struct {
	Project project.Project `json:"project"`
	// StandIns are the modules of the link that are not at hand here.
	StandIns []string `json:"standIns"`
	// Table is set if the link is that of a desk; Project is then its first rack.
	Table *LinkedTable `json:"table,omitempty"`
}

// LinkedTable is the desk of a link with its racks, under the names the desk has for them.
type LinkedTable struct {
	Desk  desk.Desk                  `json:"desk"`
	Racks map[string]project.Project `json:"racks"`
}

// ArchiveUpload is a file with everything, as SaveEverything gives it.
type ArchiveUpload struct {
	Archive []byte `json:"archive" wire:"part,archive"`
}

// FileLook asks what a file with a rack or a desk holds: a .stellwerk file or a project file.
type FileLook struct {
	File []byte `json:"file" wire:"part,file"`
	// Target names the rack to hold the file's against, for one that does not say which it is; "" finds it.
	Target string `json:"target" wire:"part,target"`
	// Member picks a rack of a file with a desk, which is then looked at like that of a file with one. "" for any other.
	Member string `json:"member" wire:"part,member"`
}

// FileMember is a rack in a file with a desk.
type FileMember struct {
	// ID is what the desk of the file calls it, which means nothing here.
	ID   string `json:"id"`
	Name string `json:"name"`
}

// FileContent is what a file holds. A file with everything says only that.
type FileContent struct {
	Kind     archive.Kind      `json:"kind"`
	Name     string            `json:"name"`
	SavedAt  string            `json:"savedAt"`
	Relation planning.Relation `json:"relation,omitempty"`
	// Target is the rack here that the file's one meets.
	Target string `json:"target,omitempty"`
	// Taken is that rack as it would be after taking the file's; for one that is not here, the file's own.
	Taken *project.Project `json:"taken,omitempty"`
	// Replaced names the user's own modules that would change with it.
	Replaced []string `json:"replaced"`
	// Desk and Members are those of a file with a desk. Each rack is then looked at and opened by itself.
	Desk    *desk.Desk   `json:"desk,omitempty"`
	Members []FileMember `json:"members,omitempty"`
}

// DeskQuery names a desk that is kept.
type DeskQuery struct {
	Desk string `json:"desk"`
}

// FileOpen is how the rack of a file comes in.
type FileOpen string

const (
	// OpenNew adds it as a rack of its own.
	OpenNew FileOpen = "new"
	// OpenVariation adds it as a variation of the target.
	OpenVariation FileOpen = "variation"
)

func (FileOpen) Values() []FileOpen { return []FileOpen{OpenNew, OpenVariation} }

type FileOpening struct {
	Revision string   `json:"revision" wire:"revision"`
	File     []byte   `json:"file" wire:"part,file"`
	As       FileOpen `json:"as" wire:"part,as"`
	Target   string   `json:"target" wire:"part,target"`
	Member   string   `json:"member" wire:"part,member"`
}

// FileNote names the rack here that has what is in a file.
type FileNote struct {
	File   []byte `json:"file" wire:"part,file"`
	Target string `json:"target" wire:"part,target"`
	Member string `json:"member" wire:"part,member"`
}

// PassportStates are states of a rack as its passport notes them.
type PassportStates struct {
	States []string `json:"states"`
}

// PassportChange takes states out of a rack's passport, or puts them in again.
type PassportChange struct {
	Rack    string   `json:"rack,omitempty" wire:"rack"`
	States  []string `json:"states"`
	Present bool     `json:"present"`
}

// FileUpload is a file as the user has it, whatever it is.
type FileUpload struct {
	File []byte `json:"file" wire:"part,file"`
}

// Found is what a file turned out to be: a file of Stellwerk's own by what it holds, or else what else it is.
type Found string

const (
	FoundRack              = Found(archive.KindRack)
	FoundDesk              = Found(archive.KindDesk)
	FoundEverything        = Found(archive.KindEverything)
	FoundProject     Found = "project"
	FoundModularGrid Found = "modulargrid"
	FoundModules     Found = "modules"
	FoundPicture     Found = "picture"
	// FoundNewer is a file of a newer Stellwerk, and FoundBroken one that cannot be read.
	FoundNewer   Found = "newer"
	FoundBroken  Found = "broken"
	FoundUnknown Found = "unknown"
)

func (Found) Values() []Found {
	return []Found{FoundRack, FoundDesk, FoundEverything, FoundProject, FoundModularGrid, FoundModules, FoundPicture, FoundNewer, FoundBroken, FoundUnknown}
}

// FileIdentity says what a file is and, as far as it is known, what is in it.
type FileIdentity struct {
	Kind    Found  `json:"kind"`
	Name    string `json:"name,omitempty"`
	SavedAt string `json:"savedAt,omitempty"`
	Racks   int    `json:"racks,omitempty"`
	Devices int    `json:"devices,omitempty"`
	Modules int    `json:"modules,omitempty"`
}

// PageOrder is what the user decided about a share page.
type PageOrder struct {
	Title   string `json:"title"`
	Text    string `json:"text"`
	Address string `json:"address"`
	Notes   bool   `json:"notes"`
	// Private is what the app itself knows must not get out, from the version it shows.
	Private []string `json:"private"`
}

// Parts hands out the files of an upload one after another, ending with io.EOF.
type Parts interface {
	Next() (name string, content io.Reader, err error)
}

type PageRequest struct {
	Order PageOrder `json:"order" wire:"part,order"`
	Files Parts     `json:"files" wire:"parts"`
}

type Page struct {
	Folder string `json:"folder"`
	Path   string `json:"path"`
	View   string `json:"view"`
}

type PageFolder struct {
	Folder string `json:"folder"`
}

// PictureAddress is where the app gets a panel picture from. It is no operation: views need it at once.
type PictureAddress struct {
	// Full is the picture as it was stored; it is read for close views.
	Full string `json:"full"`
	// Display is sharp enough for a whole panel on screen.
	Display string `json:"display"`
	// Bare is the same face without the hardware that stands on it, for views that build their own. Only drawn faces have one.
	Bare *PictureAddress `json:"bare,omitempty"`
	// Tone is the colour of the panel, shown until the picture is there. Only drawn faces have one.
	Tone string `json:"tone,omitempty"`
}
