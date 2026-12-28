package project

import (
	"slices"
	"strings"
)

// The words and limits a project is written in. The TypeScript contract takes them from here.

const (
	// HPMillimetres is the width of one HP.
	HPMillimetres = 5.08
	// MaxRowHP is the widest row a case can have.
	MaxRowHP = 500
	// MaxTextBytes is the longest text a control or setting can hold.
	MaxTextBytes = 4096
	// MaxNoteBytes is the longest note a module can carry.
	MaxNoteBytes = 4000
)

// UnsafeQueryKeys name the parts of an address that carry a secret.
var UnsafeQueryKeys = []string{"access_token", "api_key", "apikey", "authorization", "key", "password", "secret", "signature", "token"}

// ModuleKind is what a module does, the way a musician looks for it.
type ModuleKind string

const (
	ModuleSource     ModuleKind = "source"
	ModuleDrum       ModuleKind = "drum"
	ModuleFilter     ModuleKind = "filter"
	ModuleEffect     ModuleKind = "effect"
	ModuleModulation ModuleKind = "modulation"
	ModuleSequencer  ModuleKind = "sequencer"
	ModuleMixer      ModuleKind = "mixer"
	ModuleUtility    ModuleKind = "utility"
	ModuleConnection ModuleKind = "connection"
)

func (ModuleKind) Values() []ModuleKind {
	return []ModuleKind{ModuleSource, ModuleDrum, ModuleFilter, ModuleEffect, ModuleModulation, ModuleSequencer, ModuleMixer, ModuleUtility, ModuleConnection}
}

// ModuleKindNames are the words the user reads for each kind.
var ModuleKindNames = map[ModuleKind]string{
	ModuleSource: "Sound source", ModuleDrum: "Drums", ModuleFilter: "Filter", ModuleEffect: "Effect",
	ModuleModulation: "Modulation", ModuleSequencer: "Sequencer and clock", ModuleMixer: "Mixer and VCA",
	ModuleUtility: "Utility", ModuleConnection: "In and out",
}

// MaxModuleKinds is how many kinds one module can be.
const MaxModuleKinds = 3

// Permission says what may be done with a picture.
type Permission string

const (
	PermissionUnclear Permission = "unclear"
	PermissionOwn     Permission = "own"
	PermissionOpen    Permission = "open-licence"
	PermissionMaker   Permission = "maker"
)

func (Permission) Values() []Permission {
	return []Permission{PermissionUnclear, PermissionOwn, PermissionOpen, PermissionMaker}
}

type AssetRegistration string

const AssetRegistrationMapped AssetRegistration = "mapped"

func (AssetRegistration) Values() []AssetRegistration {
	return []AssetRegistration{AssetRegistrationMapped}
}

type CaseBody string

const (
	BodyLake   CaseBody = "lake"
	BodyTravel CaseBody = "travel"
	BodyFold   CaseBody = "fold"
	BodySkiff  CaseBody = "skiff"
)

func (CaseBody) Values() []CaseBody { return []CaseBody{BodyLake, BodyTravel, BodyFold, BodySkiff} }

type InstanceStatus string

const (
	StatusOwned   InstanceStatus = "owned"
	StatusOffRack InstanceStatus = "off-rack"
	StatusPlanned InstanceStatus = "planned"
	// StatusSourceOnly is a record of a source that is no real module.
	StatusSourceOnly InstanceStatus = "source-only"
	// Only read from earlier files, see Upgrade.
	statusExternal InstanceStatus = "external"
)

func (InstanceStatus) Values() []InstanceStatus {
	return []InstanceStatus{StatusOwned, StatusOffRack, StatusPlanned, StatusSourceOnly}
}

type PortDirection string

const (
	DirectionIn      PortDirection = "in"
	DirectionOut     PortDirection = "out"
	DirectionBoth    PortDirection = "both"
	DirectionUnknown PortDirection = "unknown"
)

func (PortDirection) Values() []PortDirection {
	return []PortDirection{DirectionIn, DirectionOut, DirectionBoth, DirectionUnknown}
}

type PortType string

const (
	PortJack PortType = "jack"
	// Only read from earlier files, see Upgrade.
	portContact PortType = "contact"
)

func (PortType) Values() []PortType { return []PortType{PortJack} }

// ControlKind is what a control does.
type ControlKind string

const (
	KindKnob     ControlKind = "knob"
	KindFader    ControlKind = "fader"
	KindSwitch   ControlKind = "switch"
	KindButton   ControlKind = "button"
	KindEncoder  ControlKind = "encoder"
	KindJoystick ControlKind = "joystick"
	// KindTouchPoint is bare metal to put a finger on: nothing to set, and no jack.
	KindTouchPoint ControlKind = "touchpoint"
)

func (ControlKind) Values() []ControlKind {
	return []ControlKind{KindKnob, KindFader, KindSwitch, KindButton, KindEncoder, KindJoystick, KindTouchPoint}
}

// ControlType is the hardware a button or switch is built as.
type ControlType string

const (
	TypePushbutton     ControlType = "pushbutton"
	TypeTouchpad       ControlType = "touchpad"
	TypeToggle         ControlType = "toggle"
	TypeRotarySelector ControlType = "rotary-selector"
	TypeSlide          ControlType = "slide"
)

func (ControlType) Values() []ControlType {
	return []ControlType{TypePushbutton, TypeTouchpad, TypeToggle, TypeRotarySelector, TypeSlide}
}

// KindOfType is the kind of control each type of hardware is for.
var KindOfType = map[ControlType]ControlKind{
	TypePushbutton: KindButton, TypeTouchpad: KindButton, TypeToggle: KindSwitch, TypeRotarySelector: KindSwitch, TypeSlide: KindSwitch,
}

type Axis string

const AxisHorizontal Axis = "horizontal"

func (Axis) Values() []Axis { return []Axis{AxisHorizontal} }

type Finish string

const (
	FinishPlastic Finish = "plastic"
	FinishMetal   Finish = "metal"
	// FinishClear is a see-through cap with a lamp in it, in the cap's colour.
	FinishClear Finish = "clear"
)

func (Finish) Values() []Finish { return []Finish{FinishPlastic, FinishMetal, FinishClear} }

// Rotation is how a module is turned in its row, Orientation how a source picture was turned.
type (
	Rotation    int
	Orientation int
)

func (Rotation) Values() []Rotation { return []Rotation{0, 180} }

func (Orientation) Values() []Orientation { return []Orientation{0, 90, 180, 270} }

// MidiType is how a MIDI jack that is no DIN socket is wired.
type MidiType string

const (
	MidiTypeA          MidiType = "A"
	MidiTypeB          MidiType = "B"
	MidiTypeSwitchable MidiType = "switchable"
	// MidiTypeBoth takes either by itself, without a switch.
	MidiTypeBoth MidiType = "both"
)

func (MidiType) Values() []MidiType {
	return []MidiType{MidiTypeA, MidiTypeB, MidiTypeSwitchable, MidiTypeBoth}
}

// Level is how strong the signal of a jack is meant to be.
type Level string

const (
	// LevelModular is the level modules patch each other at.
	LevelModular Level = "modular"
	// LevelLine is the level of mixers, speakers and headphones.
	LevelLine Level = "line"
)

func (Level) Values() []Level { return []Level{LevelModular, LevelLine} }

// SignalMIDI is how a signal names MIDI, alone or beside others, as in "clock / MIDI" or "USB / MIDI".
const SignalMIDI = "MIDI"

// MIDI reports whether the jack carries MIDI.
func (p Port) MIDI() bool {
	return slices.ContainsFunc(strings.Split(p.Signal, "/"), func(part string) bool { return strings.TrimSpace(part) == SignalMIDI })
}

// Socket is what a port takes. One without a socket takes a 3.5 mm plug.
type Socket string

const (
	SocketDIN      Socket = "din"
	SocketDINRing  Socket = "din-ring"
	Socket635      Socket = "6.35"
	SocketRCA      Socket = "rca"
	SocketXLR      Socket = "xlr"
	SocketCombo    Socket = "combo"
	SocketBNC      Socket = "bnc"
	SocketUSBA     Socket = "usb-a"
	SocketUSBB     Socket = "usb-b"
	SocketUSBC     Socket = "usb-c"
	SocketUSBMini  Socket = "usb-mini"
	SocketUSBMicro Socket = "usb-micro"
	SocketHDMI     Socket = "hdmi"
	SocketHDMIMini Socket = "hdmi-mini"
	SocketTOSLINK  Socket = "toslink"
	// SocketPin is a bare metal pin on a panel. Only the crocodile clip of a clip lead holds on to it.
	SocketPin Socket = "pin"
)

func (Socket) Values() []Socket {
	return []Socket{SocketDIN, SocketDINRing, Socket635, SocketRCA, SocketXLR, SocketCombo, SocketBNC, SocketUSBA, SocketUSBB, SocketUSBC, SocketUSBMini, SocketUSBMicro, SocketHDMI, SocketHDMIMini, SocketTOSLINK, SocketPin}
}
