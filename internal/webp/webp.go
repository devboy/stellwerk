// Package webp makes WebP pictures with cwebp, where it is installed.
package webp

import (
	"bytes"
	"fmt"
	"os/exec"
)

// quality keeps lettering and edges as they are to the eye at about a tenth of the size of a PNG.
const quality = "90"

// Encoder turns a PNG into a WebP.
type Encoder func(png []byte) ([]byte, error)

// Find returns an encoder, or nil where cwebp is not installed.
func Find() Encoder {
	command, err := exec.LookPath("cwebp")
	if err != nil {
		return nil
	}
	return func(png []byte) ([]byte, error) {
		run := exec.Command(command, "-quiet", "-q", quality, "-alpha_q", "100", "-sharp_yuv", "-o", "-", "--", "-")
		var out, problem bytes.Buffer
		run.Stdin, run.Stdout, run.Stderr = bytes.NewReader(png), &out, &problem
		if err := run.Run(); err != nil {
			return nil, fmt.Errorf("cwebp: %w: %s", err, problem.Bytes())
		}
		return out.Bytes(), nil
	}
}
