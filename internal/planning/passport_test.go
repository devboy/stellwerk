package planning_test

import (
	"testing"

	"github.com/devboy/stellwerk/internal/planning"
)

// A fingerprint is kept on other people's computers: if it changes for the same rack, every passport says "both changed".
func TestTheFingerprintOfARackStaysAsItWas(t *testing.T) {
	if got := planning.Fingerprint(rackProject(), nil); got != "455bf6b3bf5205c6c6c955703134f738be2ee2d26d84b8977825000ec410cc65" {
		t.Fatalf("%q", got)
	}
}
