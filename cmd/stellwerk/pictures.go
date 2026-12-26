package main

import (
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/devboy/stellwerk/internal/panelasset"
	"github.com/devboy/stellwerk/internal/panelimage"
)

var builtinPanelName = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*\.png$`)

// pictures are the uploads together with the pictures the build ships.
type pictures struct {
	*panelasset.Store
	builtin func(string) ([]byte, error)
}

func (p pictures) Read(path string) ([]byte, error) {
	if strings.HasPrefix(path, "panels/local-") {
		return p.Store.Read(path)
	}
	return p.builtin(path)
}

func readBuiltinPanelAsset(webRoot, name string) ([]byte, error) {
	if !strings.HasPrefix(name, "panels/") {
		return nil, os.ErrNotExist
	}
	if webRoot == "" {
		root, err := filepath.Abs(filepath.Join("web", "public"))
		if err != nil {
			return nil, err
		}
		if stat, err := os.Stat(root); err != nil || !stat.IsDir() {
			return nil, os.ErrNotExist
		}
		webRoot = root
	}
	webRoot, err := filepath.EvalSymlinks(webRoot)
	if err != nil {
		return nil, err
	}
	base := strings.TrimPrefix(name, "panels/")
	if !builtinPanelName.MatchString(base) || strings.Contains(name, "..") || strings.Contains(name, "\\") {
		return nil, os.ErrNotExist
	}
	panelsRoot, err := filepath.EvalSymlinks(filepath.Join(webRoot, "panels"))
	if err != nil {
		return nil, err
	}
	rootRel, err := filepath.Rel(webRoot, panelsRoot)
	if err != nil || rootRel == ".." || strings.HasPrefix(rootRel, ".."+string(filepath.Separator)) {
		return nil, os.ErrNotExist
	}
	candidate := filepath.Join(panelsRoot, base)
	resolved, err := filepath.EvalSymlinks(candidate)
	if err != nil {
		return nil, err
	}
	rel, err := filepath.Rel(panelsRoot, resolved)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return nil, os.ErrNotExist
	}
	info, err := os.Stat(resolved)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > panelimage.MaxCanonicalBytes {
		return nil, os.ErrNotExist
	}
	f, err := os.Open(resolved)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(io.LimitReader(f, panelimage.MaxCanonicalBytes+1))
}
