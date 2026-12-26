package browser

import (
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"strings"

	"github.com/devboy/stellwerk/internal/panelimage"
)

// pictures keeps the user's uploads. Pictures the site ships are files of the site, and not read here.
type pictures struct{ *session }

func (p pictures) keep(picture panelimage.Picture, err error) (string, error) {
	if err != nil {
		return "", err
	}
	p.written.Pictures[picture.Path()] = picture.PNG
	return picture.Path(), nil
}

func (p pictures) Register(data []byte) (string, error) { return p.keep(panelimage.Normalize(data)) }

func (p pictures) Restore(data []byte) (string, error) { return p.keep(panelimage.Stored(data)) }

func (p pictures) RegisterCanonicalPNG(data []byte) (string, string, error) {
	path, err := p.keep(panelimage.NormalizeCanonical(data))
	sum := sha256.Sum256(data)
	return path, hex.EncodeToString(sum[:]), err
}

func (p pictures) Read(path string) ([]byte, error) {
	if data, ok := p.written.Pictures[path]; ok {
		return data, nil
	}
	if name, ok := strings.CutPrefix(path, "panels/"); !ok || !panelimage.Name.MatchString(name) {
		return nil, fs.ErrNotExist
	}
	return p.store.Picture(path)
}
