package panelimage

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"testing"
)

func encode(t *testing.T, img image.Image) []byte {
	t.Helper()
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestDisplayCopyKeepsColourAlphaAndRegistration(t *testing.T) {
	const scale = 3
	img := image.NewNRGBA(image.Rect(0, 0, 300*scale, DisplayHeight*scale))
	red, blue := color.NRGBA{200, 30, 40, 255}, color.NRGBA{10, 60, 220, 128}
	for y := range img.Rect.Dy() {
		for x := range img.Rect.Dx() {
			switch {
			case x < 100*scale:
				img.SetNRGBA(x, y, red)
			case x >= 200*scale:
				img.SetNRGBA(x, y, blue)
			}
		}
	}
	data, err := DisplayCopy(encode(t, img))
	if err != nil {
		t.Fatal(err)
	}
	reduced, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if size := reduced.Bounds().Size(); size != (image.Point{300, DisplayHeight}) {
		t.Fatalf("size = %v", size)
	}
	for x, want := range map[int]color.NRGBA{0: red, 99: red, 100: {}, 199: {}, 200: blue, 299: blue} {
		if got := color.NRGBAModel.Convert(reduced.At(x, 500)).(color.NRGBA); got != want {
			t.Errorf("column %d = %v, want %v", x, got, want)
		}
	}
}

func TestDisplayCopyDoesNotDarkenCutoutEdgesOrFineDetail(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 8, DisplayHeight*2))
	for y := range img.Rect.Dy() {
		for x := range 8 {
			if x < 4 && x%2 == 0 {
				img.SetNRGBA(x, y, color.NRGBA{255, 255, 255, 255})
			} else if x < 4 {
				img.SetNRGBA(x, y, color.NRGBA{0, 0, 0, 255})
			} else if x%2 == 0 {
				img.SetNRGBA(x, y, color.NRGBA{240, 240, 240, 255})
			}
		}
	}
	reduced := reduce(img, 4, DisplayHeight)
	if got := reduced.NRGBAAt(0, 9); got != (color.NRGBA{188, 188, 188, 255}) {
		t.Errorf("half white, half black = %v, want the sRGB value of half the light", got)
	}
	if got := reduced.NRGBAAt(3, 9); got.R != 240 || got.A != 128 {
		t.Errorf("half covered edge = %v, want its own colour at half alpha", got)
	}
}
