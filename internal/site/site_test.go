package site

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTheSiteHoldsNoForeignPicture(t *testing.T) {
	out := t.TempDir()
	put := func(name string) {
		file := filepath.Join(out, name)
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	put("assets/brand.svg")
	put("faces/maker--module.webp")
	if _, err := Build(Options{Out: out}); err != nil {
		t.Fatal(err)
	}
	put("panels/private.PNG")
	if err := Check(out); err == nil || !strings.Contains(err.Error(), "panels/private.PNG") {
		t.Fatalf("a foreign picture went unnoticed: %v", err)
	}
}
