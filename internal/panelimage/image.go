// Package panelimage holds the rules for panel pictures: what is accepted, and the form it is kept in.
package panelimage

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg" // accepted as an upload
	"image/png"
	"regexp"
)

const (
	MaxBytes          = 8 << 20
	MaxCanonicalBytes = MaxBytes * 4
	MaxWidth          = 4096
	MaxHeight         = 4096
	MaxPixels         = 16_000_000
)

// Name matches the file name of a stored upload.
var Name = regexp.MustCompile(`^local-[0-9a-f]{64}\.png$`)

var errInvalid = errors.New("expected a valid PNG or JPEG panel image")

// Picture is an upload in the form it is stored: a PNG named by its content.
type Picture struct {
	Name string
	PNG  []byte
}

// Path is how a module refers to the picture.
func (p Picture) Path() string { return "panels/" + p.Name }

// Normalize accepts a user's PNG or JPEG of up to MaxBytes.
func Normalize(data []byte) (Picture, error) {
	if len(data) == 0 || len(data) > MaxBytes {
		return Picture{}, fmt.Errorf("image must be between 1 byte and %d bytes", MaxBytes)
	}
	return normalize(data, false)
}

// NormalizeCanonical accepts a PNG the app has prepared itself, of up to MaxCanonicalBytes.
func NormalizeCanonical(data []byte) (Picture, error) {
	if len(data) == 0 || len(data) > MaxCanonicalBytes {
		return Picture{}, fmt.Errorf("stored PNG must be between 1 byte and %d bytes", MaxCanonicalBytes)
	}
	return normalize(data, true)
}

func normalize(data []byte, onlyPNG bool) (Picture, error) {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "png" && format != "jpeg") || (onlyPNG && format != "png") || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > MaxWidth || cfg.Height > MaxHeight || int64(cfg.Width)*int64(cfg.Height) > MaxPixels {
		return Picture{}, errInvalid
	}
	img, decodedFormat, err := image.Decode(bytes.NewReader(data))
	if err != nil || decodedFormat != format {
		return Picture{}, errInvalid
	}
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		return Picture{}, errInvalid
	}
	if out.Len() > MaxCanonicalBytes {
		return Picture{}, errors.New("normalized panel image is too large")
	}
	sum := sha256.Sum256(out.Bytes())
	return Picture{Name: "local-" + hex.EncodeToString(sum[:]) + ".png", PNG: out.Bytes()}, nil
}

// Stored accepts a picture that is in its stored form already, as from a file that kept it. It is named by its content
// without being encoded again.
func Stored(data []byte) (Picture, error) {
	if len(data) == 0 || len(data) > MaxCanonicalBytes {
		return Picture{}, errInvalid
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || format != "png" || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > MaxWidth || cfg.Height > MaxHeight || int64(cfg.Width)*int64(cfg.Height) > MaxPixels {
		return Picture{}, errInvalid
	}
	sum := sha256.Sum256(data)
	return Picture{Name: "local-" + hex.EncodeToString(sum[:]) + ".png", PNG: data}, nil
}
