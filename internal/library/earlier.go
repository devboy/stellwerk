package library

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"slices"

	"github.com/devboy/stellwerk/internal/project"
)

// earlier.json holds every form each module of the library has ever had. A copy of one of them is the library's and not
// a change of its user, also in a data file or a step of the history from before the library changed it. `go run
// ./cmd/earlierforms`, which is part of `make format`, adds the forms that are new; none is ever taken out.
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

// shipped reports whether the library has ever had this module in this form.
func shipped(d project.Definition) bool {
	forms := earlier[d.ID]
	return forms != nil && slices.Contains(forms, Fingerprint(d))
}
