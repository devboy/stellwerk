package planning

import (
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

func TestAnotherPanelIsAnotherBuild(t *testing.T) {
	built := func(variant string) string {
		return buildOf(project.Project{
			Definitions: []project.Definition{{ID: "maker/model", HP: 8, DefaultVariant: "silver", Variants: []project.Variant{{ID: "silver"}, {ID: "black"}}}},
			Instances:   []project.Instance{{ID: "one", DefinitionID: "maker/model", Variant: variant}},
		})
	}
	if built("black") == built("") {
		t.Error("a black panel counts as the same build as the silver one")
	}
	if built("silver") != built("") || built("gold") != built("") {
		t.Error("naming the default panel, or one that does not exist, changed the build")
	}
}
