// Package makers is what the library knows about the makers of its modules.
package makers

import (
	_ "embed"
	"encoding/json"
)

//go:embed makers.json
var file []byte

// Aliases are the other names a maker is known by, under the name the library uses.
var Aliases = func() map[string][]string {
	aliases := map[string][]string{}
	if err := json.Unmarshal(file, &aliases); err != nil {
		panic("data/library/makers.json: " + err.Error())
	}
	return aliases
}()
