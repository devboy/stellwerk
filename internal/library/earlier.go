package library

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"slices"

	"github.com/devboy/stellwerk/internal/project"
)

// Until racks stopped holding the whole library, a data file kept a copy of every module as it was shipped then. An
// unused copy that is exactly such an earlier form is the library's and not a change of its user; one that is used stays,
// so that the rack looks as before.
//
// earlier.json holds every form in the history up to d1c060f, written by `go run ./cmd/earlierforms d1c060f`. It is
// closed for good with the first published version that leaves the library out of racks, as files written since hold no
// unused module of it. Until that version is out, run the command again with the last state published without it.
//
//go:embed earlier.json
var earlierForms []byte

var earlier = func() map[string][]string {
	forms := map[string][]string{}
	if err := json.Unmarshal(earlierForms, &forms); err != nil {
		panic(err)
	}
	return forms
}()

// Fingerprint names one form of a module.
func Fingerprint(d project.Definition) string {
	data, _ := json.Marshal(d)
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:8])
}

func shippedEarlier(d project.Definition) bool {
	forms := earlier[d.ID]
	return forms != nil && slices.Contains(forms, Fingerprint(d))
}
