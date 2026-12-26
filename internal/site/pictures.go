package site

import (
	"bytes"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/panelimage"
	"github.com/devboy/stellwerk/internal/webp"
)

// fullHeight is the most a view reads: the closest look at a panel in 3D.
const fullHeight = 2048

type converter struct {
	webp webp.Encoder
	rsvg string
}

func tools() converter {
	encode := webp.Find()
	if encode == nil {
		log.Print("cwebp is not installed: pictures stay PNG and are several times larger")
	}
	rsvg, err := exec.LookPath("rsvg-convert")
	if err != nil {
		log.Print("rsvg-convert is not installed: drawn faces stay vectors and do not show in 3D")
	}
	return converter{encode, rsvg}
}

// encode writes a picture and gives the file name it got.
func (c converter) encode(png []byte, to string) (string, error) {
	if c.webp == nil {
		return to + ".png", os.WriteFile(to+".png", png, 0o644)
	}
	data, err := c.webp(png)
	if err != nil {
		return "", err
	}
	return to + ".webp", os.WriteFile(to+".webp", data, 0o644)
}

// convert writes the two sizes of a picture into the site.
func (c converter) convert(file, to string) (full, display string, err error) {
	ending := strings.ToLower(filepath.Ext(file))
	asItIs := func() (string, string, error) {
		data, err := os.ReadFile(file)
		if err != nil {
			return "", "", err
		}
		return to + ending, to + ending, os.WriteFile(to+ending, data, 0o644)
	}
	var at func(height int) ([]byte, error)
	switch {
	case ending == ".webp", ending == ".svg" && c.rsvg == "":
		return asItIs()
	case ending == ".svg":
		at = func(height int) ([]byte, error) {
			return exec.Command(c.rsvg, "--height", strconv.Itoa(height), "--keep-aspect-ratio", file).Output()
		}
	default:
		data, err := os.ReadFile(file)
		if err != nil {
			return "", "", err
		}
		at = func(height int) ([]byte, error) { return panelimage.Reduced(data, height) }
	}
	large, err := at(fullHeight)
	if err != nil {
		return "", "", err
	}
	if full, err = c.encode(large, to); err != nil {
		return "", "", err
	}
	small, err := at(panelimage.DisplayHeight)
	if err != nil || bytes.Equal(small, large) {
		return full, full, err
	}
	display, err = c.encode(small, to+".display")
	return full, display, err
}

// writePictures gives the address of every picture by the path modules refer to it by, and the files written.
func (b *builder) writePictures() (map[string]contract.PictureAddress, map[string]bool, error) {
	addresses, written := map[string]contract.PictureAddress{}, map[string]bool{}
	var (
		mu       sync.Mutex
		group    sync.WaitGroup
		problems []error
	)
	if len(b.pictures) == 0 {
		return addresses, written, nil
	}
	slots, c := make(chan struct{}, runtime.NumCPU()), tools()
	for _, picture := range b.pictures {
		group.Add(1)
		slots <- struct{}{}
		go func() {
			defer func() { <-slots; group.Done() }()
			to := filepath.Join(b.Out, "library", filepath.FromSlash(picture.out))
			err := os.MkdirAll(filepath.Dir(to), 0o755)
			var full, display string
			if err == nil {
				full, display, err = c.convert(picture.file, to)
			}
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				problems = append(problems, fmt.Errorf("%s: %w", picture.file, err))
				return
			}
			address := func(file string) string {
				name := path.Join("library", path.Dir(picture.out), filepath.Base(file))
				written[name] = true
				return name
			}
			addresses[picture.address] = contract.PictureAddress{Full: address(full), Display: address(display)}
		}()
	}
	group.Wait()
	return addresses, written, errors.Join(problems...)
}
