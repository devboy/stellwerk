package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"testing"
)

// A form that is missing from the list makes an old copy of a module look like a change of its user.
func TestTheListHoldsEveryFormUpToItsRevision(t *testing.T) {
	kept, err := os.ReadFile("../../internal/library/earlier.json")
	if err != nil {
		t.Fatal(err)
	}
	var held listed
	if err := json.Unmarshal(kept, &held); err != nil {
		t.Fatal(err)
	}
	history := exec.Command("git", "cat-file", "-e", held.UpTo+"^{commit}")
	history.Dir = "../.."
	if err := history.Run(); err != nil {
		t.Skip("the history is not here, as in a shallow clone")
	}
	if string(kept) != string(list("../..", held.UpTo)) {
		t.Fatalf("earlier.json is not the list up to %s: run `go run ./cmd/earlierforms %s`", held.UpTo, held.UpTo)
	}
}
