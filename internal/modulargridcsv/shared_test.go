package modulargridcsv_test

import (
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/modulargridcsv"
)

func TestAnotherModulesNameAsAnAliasNeedsAReason(t *testing.T) {
	known := []modulargridcsv.Known{
		{ID: "make-noise/dpo", Maker: "Make Noise", Model: "DPO"},
		{ID: "pulp-logic/fsr", Maker: "Pulp Logic", Model: "FSR", Aliases: []string{"DPO"}},
	}
	problems := modulargridcsv.CheckAliases(known, nil)
	if len(problems) != 1 || !strings.Contains(problems[0], "make-noise/dpo, pulp-logic/fsr") {
		t.Fatal(problems)
	}
	stated := []modulargridcsv.Sharing{{Why: "one design", Names: []string{"DPO"}, Modules: []string{"make-noise/dpo", "pulp-logic/fsr"}}}
	if problems := modulargridcsv.CheckAliases(known, stated); len(problems) != 0 {
		t.Fatal(problems)
	}
	known[1].Aliases = nil
	if problems := modulargridcsv.CheckAliases(known, stated); len(problems) == 0 {
		t.Fatal("a sharing that no longer holds stays listed")
	}
}
