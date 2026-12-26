package project

import (
	"encoding/json"
	"os"
	"testing"
)

// The tests of web/src/model/caseChange.ts hand their results to this one, because Validate has the last word.
func TestGivenProjects(t *testing.T) {
	file := os.Getenv("STELLWERK_PROJECTS")
	if file == "" {
		t.Skip("no projects given")
	}
	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var given []json.RawMessage
	if err := json.Unmarshal(data, &given); err != nil {
		t.Fatal(err)
	}
	for index, one := range given {
		if _, err := DecodeJSON(one); err != nil {
			t.Errorf("project %d: %v", index, err)
		}
	}
}
