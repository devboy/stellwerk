package modulargridcsv

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

const header = "ModulesRack.row,ModulesRack.col,Module.name,Module.te,Module.current5v,Module.current_plus,Module.current_min,Module.depth,Module.is_passive,Module.vendor_id,Module.id,Module.Vendor.name\r\n"

func TestParseDeduplicatesMetadataAndPreservesZeroAndMissing(t *testing.T) {
	input := "\ufeff" + header + "1,1,\"Osc,illator\",2,0,,12,40,true,7,99,\"Acme, Inc.\"\r\n2,3,\"Osc,illator\",2,0,,12,40,true,7,99,\"Acme, Inc.\"\r\n"
	rows, err := Parse([]byte(input))
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].Occurrences != 2 || rows[0].SourceRows[0] != 2 || rows[0].SourceRows[1] != 3 || rows[0].Model != "Osc,illator" || rows[0].Current5V == nil || *rows[0].Current5V != 0 || rows[0].CurrentPlus != nil || rows[0].Manufacturer == nil || *rows[0].Manufacturer != "Acme, Inc." {
		t.Fatalf("unexpected drafts: %#v", rows)
	}
	b, err := json.Marshal(rows[0])
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(b), `"row":`) || strings.Contains(string(b), `"col":`) {
		t.Fatalf("placement leaked into draft: %s", b)
	}
}

func TestParseRejectsConflictingDuplicate(t *testing.T) {
	input := header + "1,1,One,2,,,,,false,1,7,V\r\n2,2,Two,2,,,,,false,1,7,V\r\n"
	_, err := Parse([]byte(input))
	var conflict *ConflictError
	if !errors.As(err, &conflict) || conflict.ModuleID != "7" || len(conflict.Rows) != 2 || len(conflict.Fields) != 1 || conflict.Fields[0] != "model" {
		t.Fatalf("expected duplicate conflict details, got %#v (%v)", conflict, err)
	}
}

func TestParseRejectsUnknownHeaderAndBadIdentityAndHP(t *testing.T) {
	if _, err := Parse([]byte(strings.Replace(header, "Module.te", "Module.hp", 1))); err == nil {
		t.Fatal("accepted unknown header")
	}
	for _, row := range []string{"1,1,X,2.5,,,,,false,1,7,V\r\n", "1,1,X,2,,,,,false,1,nope,V\r\n"} {
		if _, err := Parse([]byte(header + row)); err == nil {
			t.Fatalf("accepted invalid row %q", row)
		}
	}
}
