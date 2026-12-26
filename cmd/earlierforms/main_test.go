package main

import (
	"os"
	"os/exec"
	"testing"
)

// A form that is missing from the list makes a copy of it look like a change of its user.
func TestNoFormOfAModuleIsMissingFromTheList(t *testing.T) {
	kept, err := os.ReadFile("../../internal/library/earlier.json")
	if err != nil {
		t.Fatal(err)
	}
	history := exec.Command("git", "rev-parse", "HEAD")
	history.Dir = "../.."
	if err := history.Run(); err != nil {
		t.Skip("there is no history here")
	}
	if string(kept) != string(list("../..", kept)) {
		t.Fatal("internal/library/earlier.json lacks forms of modules: run `go run ./cmd/earlierforms`, or `make format`")
	}
}
