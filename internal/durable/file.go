// Package durable replaces whole files so that a reader, or a restart after a crash, finds either the old or the new content.
package durable

import (
	"fmt"
	"os"
	"path/filepath"
)

// Replace writes data to path. The first result reports whether path already holds the new content, which can be true even if the final sync failed.
func Replace(path string, data []byte) (bool, error) {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return false, err
	}
	temporary, err := writeTemporary(dir, data)
	if err != nil {
		return false, err
	}
	if err := os.Rename(temporary, path); err != nil {
		_ = os.Remove(temporary)
		return false, err
	}
	if err := syncDirectory(dir); err != nil {
		return true, fmt.Errorf("file was replaced but its directory could not be synced: %w", err)
	}
	return true, nil
}

func writeTemporary(dir string, data []byte) (name string, err error) {
	f, err := os.CreateTemp(dir, ".project-*.tmp")
	if err != nil {
		return "", err
	}
	defer func() {
		_ = f.Close()
		if err != nil {
			_ = os.Remove(f.Name())
		}
	}()
	if _, err = f.Write(data); err != nil {
		return "", err
	}
	if err = f.Sync(); err != nil {
		return "", err
	}
	return f.Name(), f.Close()
}

func syncDirectory(dir string) error {
	d, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer d.Close()
	return d.Sync()
}
