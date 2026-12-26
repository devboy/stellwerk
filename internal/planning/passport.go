package planning

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"slices"

	"github.com/devboy/stellwerk/internal/project"
)

// Passport is what tells a rack apart between computers. It is kept beside the rack, never inside it.
type Passport struct {
	ID string `json:"id"`
	// HandedOver are the fingerprints of the states that went out or came in, the latest last.
	HandedOver []string `json:"handedOver"`
}

const maxHandedOver = 200

var fingerprintPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

// ReadPassport gives a stored passport. One that is missing or damaged is none: the rack is then not recognised, which
// never takes anything away.
func ReadPassport(data []byte) Passport {
	var p Passport
	if json.Unmarshal(data, &p) != nil || !p.Valid() {
		return Passport{}
	}
	return p
}

// Valid reports whether this is a passport at all.
func (p Passport) Valid() bool {
	return ValidID(p.ID) && len(p.HandedOver) <= maxHandedOver &&
		!slices.ContainsFunc(p.HandedOver, func(f string) bool { return !fingerprintPattern.MatchString(f) })
}

// Note adds states that went out or came in, each once, as the latest ones.
func (p Passport) Note(fingerprints ...string) Passport {
	noted := slices.Clone(p.HandedOver)
	for _, fingerprint := range fingerprints {
		noted = append(slices.DeleteFunc(noted, func(f string) bool { return f == fingerprint }), fingerprint)
	}
	p.HandedOver = noted[max(0, len(noted)-maxHandedOver):]
	return p
}

// Without takes states out again, as after an Undo of what had brought them in.
func (p Passport) Without(fingerprints ...string) Passport {
	p.HandedOver = slices.DeleteFunc(slices.Clone(p.HandedOver), func(f string) bool { return slices.Contains(fingerprints, f) })
	return p
}

// Latest is the state that went out or came in last: in a file, the one it holds.
func (p Passport) Latest() string {
	if len(p.HandedOver) == 0 {
		return ""
	}
	return p.HandedOver[len(p.HandedOver)-1]
}

// Fingerprint names a state of a rack: its modules and their places, case, cables, knobs, notes and the user's own
// modules. The library's modules are not in it, so that an update of the library is no change.
func Fingerprint(p project.Project, own []project.Definition) string {
	byID := func(a, b string) int { return cmp.Compare(a, b) }
	instances := slices.Clone(p.Instances)
	used := map[string]bool{}
	for i, x := range instances {
		used[x.DefinitionID] = true
		if len(x.Values) == 0 {
			instances[i].Values = nil
		}
		if len(x.Settings) == 0 {
			instances[i].Settings = nil
		}
	}
	slices.SortFunc(instances, func(a, b project.Instance) int { return byID(a.ID, b.ID) })
	modules := slices.DeleteFunc(slices.Clone(own), func(d project.Definition) bool { return !used[d.ID] })
	slices.SortFunc(modules, func(a, b project.Definition) int { return byID(a.ID, b.ID) })
	built := p.Case
	built.Placements = slices.SortedFunc(slices.Values(p.Case.Placements), func(a, b project.Placement) int { return byID(a.InstanceID, b.InstanceID) })
	cables := slices.SortedFunc(slices.Values(p.Patch.Connections), func(a, b project.Connection) int { return byID(a.ID, b.ID) })
	tags := slices.SortedFunc(slices.Values(p.Patch.Paths), func(a, b project.Path) int { return byID(a.ID, b.ID) })
	data, _ := json.Marshal(struct {
		Instances []project.Instance
		Case      project.Case
		Cables    []project.Connection
		Tags      []project.Path
		Own       []project.Definition
	}{instances, built, cables, tags, modules})
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// Relation is how the rack of a file stands to the racks that are here.
type Relation string

const (
	// RelationNew is a rack that is not here.
	RelationNew Relation = "new"
	// RelationSame is the rack as it stands here.
	RelationSame Relation = "same"
	// RelationFurther goes on from the state that stands here.
	RelationFurther Relation = "further"
	// RelationOlder is a state that the one here has left behind.
	RelationOlder Relation = "older"
	// RelationBoth was changed here and there.
	RelationBoth Relation = "both"
	// RelationUnlinked is a file that does not say which rack it is, held against one the user names.
	RelationUnlinked Relation = "unlinked"
)

// Values are all relations there are.
func (Relation) Values() []Relation {
	return []Relation{RelationNew, RelationSame, RelationFurther, RelationOlder, RelationBoth, RelationUnlinked}
}

// Kept is a rack that is here, with its passport and the fingerprint of how it stands now.
type Kept struct {
	ID       string
	Passport Passport
	State    string
	// Modules are the ids of its modules.
	Modules []string
	// OnDesk means that it stands on a desk with other things.
	OnDesk bool
}

// Modules are the ids of the modules of a rack, which copies and later states of it go on using.
func Modules(p project.Project) []string {
	ids := make([]string, len(p.Instances))
	for i, x := range p.Instances {
		ids[i] = x.ID
	}
	return ids
}

// Match finds the rack a file meets. state is the file's rack as it reads here; arrived.Latest is what its sender called
// it, which counts too. A rack that is as the file has it wins, so that nothing is asked; then one on a desk, whose cables
// are at stake, before a variation beside it; and of several that fit equally well, the first. One state only follows another if the
// racks have a module in common: a passport may have been left behind on other content.
func Match(arrived Passport, state string, modules []string, racks []Kept) (string, Relation) {
	ours := slices.DeleteFunc(slices.Clone(racks), func(k Kept) bool { return !arrived.Valid() || k.Passport.ID != arrived.ID })
	if len(ours) == 0 {
		return "", RelationNew
	}
	same := func(k Kept) bool { return k.State == state || k.State == arrived.Latest() }
	if standing := slices.DeleteFunc(slices.Clone(ours), func(k Kept) bool { return !k.OnDesk }); len(standing) > 0 && !slices.ContainsFunc(ours, same) {
		ours = standing
	}
	related := func(k Kept) bool {
		return slices.ContainsFunc(k.Modules, func(id string) bool { return slices.Contains(modules, id) })
	}
	for _, way := range []struct {
		relation Relation
		fits     func(Kept) bool
	}{
		{RelationSame, same},
		{RelationFurther, func(k Kept) bool { return related(k) && slices.Contains(arrived.HandedOver, k.State) }},
		{RelationOlder, func(k Kept) bool {
			return related(k) && (slices.Contains(k.Passport.HandedOver, state) || slices.Contains(k.Passport.HandedOver, arrived.Latest()))
		}},
	} {
		if at := slices.IndexFunc(ours, way.fits); at >= 0 {
			return ours[at].ID, way.relation
		}
	}
	return ours[0].ID, RelationBoth
}
