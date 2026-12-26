// Package panelasset keeps user-supplied panel images as immutable, same-origin files.
// It deliberately has no remote-fetch or project-file role.
package panelasset

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/devboy/stellwerk/internal/panelimage"
)

type Store struct{ dir string }

// NewStore creates (if needed) and captures a dedicated asset directory.
func NewStore(dir string) (*Store, error) {
	if dir == "" {
		return nil, errors.New("panel asset directory is required")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	root, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	return &Store{dir: root}, nil
}

// Register stores a user's upload and returns the path a module refers to it by.
func (s *Store) Register(data []byte) (string, error) {
	picture, err := panelimage.Normalize(data)
	if err != nil {
		return "", err
	}
	return s.keep(picture)
}

// RegisterCanonicalPNG stores a PNG the app has prepared, which may be larger than an upload. It also gives the digest
// of what was sent.
func (s *Store) RegisterCanonicalPNG(data []byte) (string, string, error) {
	picture, err := panelimage.NormalizeCanonical(data)
	if err != nil {
		return "", "", err
	}
	path, err := s.keep(picture)
	if err != nil {
		return "", "", err
	}
	sum := sha256.Sum256(data)
	return path, hex.EncodeToString(sum[:]), nil
}

// Restore keeps a picture that was stored before and comes back from a file.
func (s *Store) Restore(data []byte) (string, error) {
	picture, err := panelimage.Stored(data)
	if err != nil {
		return "", err
	}
	return s.keep(picture)
}

func (s *Store) keep(picture panelimage.Picture) (string, error) {
	target := filepath.Join(s.dir, picture.Name)
	tmp, err := os.CreateTemp(s.dir, ".panel-asset-*")
	if err != nil {
		return "", err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if err := tmp.Chmod(0o644); err != nil {
		tmp.Close()
		return "", err
	}
	if _, err := tmp.Write(picture.PNG); err != nil {
		tmp.Close()
		return "", err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return "", err
	}
	if err := tmp.Close(); err != nil {
		return "", err
	}
	if err := os.Link(tmpName, target); err != nil {
		if !errors.Is(err, os.ErrExist) {
			return "", err
		}
		info, statErr := os.Lstat(target)
		if statErr != nil || !info.Mode().IsRegular() {
			return "", errors.New("panel asset path is already occupied")
		}
		old, readErr := os.ReadFile(target)
		if readErr != nil || !bytes.Equal(old, picture.PNG) {
			return "", errors.New("panel asset path is already occupied")
		}
	}
	return picture.Path(), nil
}

// Open returns only a strict local asset name; user-controlled path components
// are never joined or normalized into a filesystem path.
func (s *Store) Open(name string) (*os.File, error) {
	if !panelimage.Name.MatchString(name) || strings.Contains(name, "..") {
		return nil, os.ErrNotExist
	}
	f, err := os.Open(filepath.Join(s.dir, name))
	if err != nil {
		return nil, err
	}
	info, err := os.Lstat(filepath.Join(s.dir, name))
	if err != nil || !info.Mode().IsRegular() {
		f.Close()
		return nil, os.ErrNotExist
	}
	return f, nil
}

// Read returns a stored image by its path below the asset root, "panels/local-….png".
func (s *Store) Read(path string) ([]byte, error) {
	f, err := s.Open(strings.TrimPrefix(path, "panels/"))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(io.LimitReader(f, panelimage.MaxCanonicalBytes+1))
}

// Paths lists every stored image.
func (s *Store) Paths() ([]string, error) {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil, err
	}
	var paths []string
	for _, entry := range entries {
		if panelimage.Name.MatchString(entry.Name()) {
			paths = append(paths, "panels/"+entry.Name())
		}
	}
	return paths, nil
}
