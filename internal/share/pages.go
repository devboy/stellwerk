// Package share writes share pages: folders of plain files that work on any web
// server. It only ever writes to its own directory and sends nothing anywhere.
package share

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sync"

	"github.com/devboy/stellwerk/internal/sharepage"
)

var folderName = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// Pages keeps each share page in a folder of its own.
type Pages struct {
	dir string
	// naming keeps two exports at once from choosing the same folder.
	naming sync.Mutex
}

func NewPages(dir string) *Pages { return &Pages{dir: dir} }

// draft is a page being written. It becomes visible at once and complete, or not at all.
type draft struct {
	pages *Pages
	dir   string
}

func (p *Pages) begin() (*draft, error) {
	if err := os.MkdirAll(p.dir, 0o755); err != nil {
		return nil, err
	}
	dir, err := os.MkdirTemp(p.dir, ".draft-*")
	if err != nil {
		return nil, err
	}
	return &draft{pages: p, dir: dir}, nil
}

func (d *draft) add(name string, content io.Reader) error {
	target := filepath.Join(d.dir, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return err
	}
	file, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	_, err = io.Copy(file, content)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	return err
}

// publish gives the page its final name. An earlier page is never replaced.
func (d *draft) publish(title string) (string, error) {
	if err := os.Chmod(d.dir, 0o755); err != nil {
		return "", err
	}
	d.pages.naming.Lock()
	defer d.pages.naming.Unlock()
	base := sharepage.Name(title)
	for attempt := 1; ; attempt++ {
		name := base
		if attempt > 1 {
			name = fmt.Sprintf("%s-%d", base, attempt)
		}
		target := filepath.Join(d.pages.dir, name)
		if _, err := os.Lstat(target); err == nil {
			continue
		}
		if err := os.Rename(d.dir, target); err != nil {
			return "", err
		}
		return name, nil
	}
}

func (d *draft) discard() { os.RemoveAll(d.dir) }

// path returns the folder of a finished page.
func (p *Pages) path(name string) (string, error) {
	if !folderName.MatchString(name) {
		return "", os.ErrNotExist
	}
	dir := filepath.Join(p.dir, name)
	if info, err := os.Lstat(dir); err != nil || !info.IsDir() {
		return "", os.ErrNotExist
	}
	return dir, nil
}

// file returns a file of a finished page.
func (p *Pages) file(folder, name string) (string, error) {
	dir, err := p.path(folder)
	if err != nil || !sharepage.Allowed(name) {
		return "", os.ErrNotExist
	}
	return filepath.Join(dir, filepath.FromSlash(name)), nil
}
