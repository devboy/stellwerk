package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestReadBuiltinPanelAssetIsScopedToPanels(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "panels")
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	data := testPNG(t)
	if err := os.WriteFile(filepath.Join(dir, "shipped.png"), data, 0o644); err != nil {
		t.Fatal(err)
	}
	got, err := readBuiltinPanelAsset(root, "panels/shipped.png")
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(data) {
		t.Fatal("resolved panel bytes differ")
	}
	for _, name := range []string{"panels/../secret.png", "panels/local-abc.png", "../panels/shipped.png"} {
		if _, err := readBuiltinPanelAsset(root, name); err == nil {
			t.Fatalf("accepted unsafe asset path %q", name)
		}
	}
	outside := filepath.Join(t.TempDir(), "outside.png")
	if err := os.WriteFile(outside, data, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(dir, "escape.png")); err != nil {
		t.Fatal(err)
	}
	if _, err := readBuiltinPanelAsset(root, "panels/escape.png"); err == nil {
		t.Fatal("accepted panel symlink outside panels root")
	}
}
