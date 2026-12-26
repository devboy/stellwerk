package site

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

func write(t *testing.T, file string, data []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, data, 0o644); err != nil {
		t.Fatal(err)
	}
}

func picture(t *testing.T, shade uint8) []byte {
	t.Helper()
	img := image.NewGray(image.Rect(0, 0, 20, 64))
	img.SetGray(1, 1, color.Gray{shade})
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

// files are all files below a folder, by name.
func files(t *testing.T, dir string) string {
	t.Helper()
	var names []string
	if err := filepath.WalkDir(dir, func(file string, entry fs.DirEntry, err error) error {
		if err == nil && !entry.IsDir() {
			names = append(names, strings.TrimPrefix(file, dir+"/"))
		}
		return err
	}); err != nil {
		t.Fatal(err)
	}
	return strings.Join(names, " ")
}

func TestAPublicSiteHoldsOnlyClearedPictures(t *testing.T) {
	dir := t.TempDir()
	p := project.Blank()
	module := func(id string, permission project.Permission) project.Definition {
		return project.Definition{ID: id, Manufacturer: "Maker", Model: id, HP: 4, PanelHeightMM: 128.5, Ports: []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{},
			PanelAsset: &project.Asset{Path: "panels/" + strings.ReplaceAll(id, "/", "-") + ".png", Permission: permission}}
	}
	p.Definitions = []project.Definition{module("maker/private", ""), module("maker/cleared", project.PermissionMaker)}
	data, _ := json.Marshal(p)
	o := Options{Out: filepath.Join(dir, "out"), Project: filepath.Join(dir, "project.json"), Libraries: []string{filepath.Join(dir, "library")}, Public: true}
	write(t, o.Project, data)
	write(t, filepath.Join(dir, "library", "maker", "private", "photo.png"), picture(t, 1))
	write(t, filepath.Join(dir, "library", "maker", "private", "drawing.svg"), []byte(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="128"/>`))
	write(t, filepath.Join(dir, "library", "maker", "cleared", "photo.png"), picture(t, 2))
	write(t, filepath.Join(o.Out, "panels", "old.png"), picture(t, 3))
	if _, err := Build(o); err != nil {
		t.Fatal(err)
	}
	built := files(t, o.Out)
	if strings.Contains(built, "maker/private/photo") || strings.Contains(built, "old.png") || !strings.Contains(built, "maker/private/drawing") || !strings.Contains(built, "maker/cleared/photo") {
		t.Fatal(built)
	}

	private := picture(t, 1)
	write(t, filepath.Join(o.Out, "data", "leftover"), private)
	sum, err := digest(filepath.Join(o.Out, "data", "leftover"))
	if err != nil {
		t.Fatal(err)
	}
	if err := Check(o.Out, map[string]bool{}, map[string]string{sum: "photo.png"}); err == nil || !strings.Contains(err.Error(), "data/leftover") || !strings.Contains(err.Error(), "maker/cleared/photo") {
		t.Fatalf("a copy of a private picture and an unexpected one went unnoticed: %v", err)
	}

	o.Public = false
	if _, err := Build(o); err != nil {
		t.Fatal(err)
	}
	if built := files(t, o.Out); !strings.Contains(built, "maker/private/photo") {
		t.Fatalf("the private build lacks the photograph: %s", built)
	}
}
