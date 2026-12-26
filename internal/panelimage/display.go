package panelimage

import (
	"bytes"
	"image"
	"image/draw"
	"image/png"
	"math"
)

// DisplayHeight is the height of a display copy. On a 128.5 mm Eurorack panel it
// gives 8 pixels per millimetre, sharp until the panel fills half a large screen.
const DisplayHeight = 1024

// DisplayCopy reduces an image to the display height.
func DisplayCopy(original []byte) ([]byte, error) { return Reduced(original, DisplayHeight) }

// Reduced is a PNG of an image at most this high. One that is not higher is given back as it is.
func Reduced(original []byte, height int) ([]byte, error) {
	config, _, err := image.DecodeConfig(bytes.NewReader(original))
	if err != nil {
		return nil, err
	}
	if config.Height <= height {
		return original, nil
	}
	decoded, _, err := image.Decode(bytes.NewReader(original))
	if err != nil {
		return nil, err
	}
	width := max(1, int(math.Round(float64(config.Width)*float64(height)/float64(config.Height))))
	var out bytes.Buffer
	if err := png.Encode(&out, reduce(straightAlpha(decoded), width, height)); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func straightAlpha(source image.Image) *image.NRGBA {
	if already, ok := source.(*image.NRGBA); ok {
		return already
	}
	bounds := source.Bounds()
	converted := image.NewNRGBA(image.Rect(0, 0, bounds.Dx(), bounds.Dy()))
	draw.Draw(converted, converted.Bounds(), source, bounds.Min, draw.Src)
	return converted
}

var linearFromSRGB = func() (table [256]float32) {
	for value := range table {
		encoded := float64(value) / 255
		if encoded <= 0.04045 {
			table[value] = float32(encoded / 12.92)
		} else {
			table[value] = float32(math.Pow((encoded+0.055)/1.055, 2.4))
		}
	}
	return table
}()

const srgbSteps = 1 << 14

var srgbFromLinear = func() (table [srgbSteps + 1]uint8) {
	for step := range table {
		linear := float64(step) / srgbSteps
		encoded := 12.92 * linear
		if linear > 0.0031308 {
			encoded = 1.055*math.Pow(linear, 1/2.4) - 0.055
		}
		table[step] = uint8(math.Round(encoded * 255))
	}
	return table
}()

// span lists which source pixels a target pixel covers, and how much of each.
type span struct {
	first   int
	weights []float32
}

func spans(from, to int) []span {
	result := make([]span, to)
	scale := float64(from) / float64(to)
	for index := range result {
		start, end := float64(index)*scale, float64(index+1)*scale
		first, last := int(start), min(from, int(math.Ceil(end)))
		weights := make([]float32, 0, last-first)
		for pixel := first; pixel < last; pixel++ {
			covered := math.Min(end, float64(pixel+1)) - math.Max(start, float64(pixel))
			weights = append(weights, float32(covered/scale))
		}
		result[index] = span{first, weights}
	}
	return result
}

// reduce averages the area each target pixel covers, in linear light and weighted
// by alpha. That is what a GPU's mipmaps do, so both sizes look alike when drawn small.
func reduce(source *image.NRGBA, width, height int) *image.NRGBA {
	target := image.NewNRGBA(image.Rect(0, 0, width, height))
	columns, rows := spans(source.Rect.Dx(), width), spans(source.Rect.Dy(), height)
	line, sum := make([]float32, width*4), make([]float32, width*4)
	for y, row := range rows {
		clear(sum)
		for offset, rowWeight := range row.weights {
			pixels := source.Pix[(row.first+offset)*source.Stride:]
			for x, column := range columns {
				var red, green, blue, alpha float32
				at := column.first * 4
				for _, weight := range column.weights {
					covered := weight * float32(pixels[at+3]) / 255
					red += covered * linearFromSRGB[pixels[at]]
					green += covered * linearFromSRGB[pixels[at+1]]
					blue += covered * linearFromSRGB[pixels[at+2]]
					alpha += covered
					at += 4
				}
				line[x*4], line[x*4+1], line[x*4+2], line[x*4+3] = red, green, blue, alpha
			}
			for index, value := range line {
				sum[index] += rowWeight * value
			}
		}
		out := target.Pix[y*target.Stride:]
		for x := range width {
			alpha := sum[x*4+3]
			if alpha <= 0 {
				continue
			}
			for channel := range 3 {
				linear := min(1, sum[x*4+channel]/alpha)
				out[x*4+channel] = srgbFromLinear[int(linear*srgbSteps+0.5)]
			}
			out[x*4+3] = uint8(min(255, alpha*255+0.5))
		}
	}
	return target
}
