// Package modulargridcsv reads a rack as ModularGrid exports it to CSV, finds its modules in the library and builds the
// rack from it.
package modulargridcsv

import (
	"bytes"
	"encoding/csv"
	"errors"
	"io"
	"math"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/devboy/stellwerk/internal/project"
)

// Line is one module of the file at its place. Row and Col count from 1; Col is the first HP it takes.
type Line struct {
	Row, Col  float64
	Name      string
	Maker     string
	HP        float64
	DepthMM   float64
	Power     *project.Rails
	IsPassive bool
}

var errNotARack = errors.New("This is not a rack as ModularGrid exports it to CSV.")
var ErrDamaged = errors.New("This file is damaged: a line of it cannot be read.")

// maxLines keeps a file that is no rack from filling the memory.
const maxLines = 3000

// Read gives the modules of a data sheet. A sheet of an empty rack has none.
func Read(data []byte) ([]Line, error) {
	data = bytes.TrimPrefix(data, []byte("\ufeff"))
	if !utf8.Valid(data) {
		return nil, errNotARack
	}
	r := csv.NewReader(bytes.NewReader(data))
	if first, _, _ := bytes.Cut(data, []byte("\n")); bytes.Count(first, []byte(";")) > bytes.Count(first, []byte(",")) {
		r.Comma = ';'
	}
	r.FieldsPerRecord = -1
	header, err := r.Read()
	if err != nil {
		return nil, errNotARack
	}
	at := map[string]int{}
	for i, name := range header {
		at[strings.TrimSpace(name)] = i
	}
	for _, needed := range []string{"ModulesRack.row", "ModulesRack.col", "Module.name", "Module.te"} {
		if _, found := at[needed]; !found {
			return nil, errNotARack
		}
	}
	lines := []Line{}
	for {
		record, err := r.Read()
		if err == io.EOF {
			return lines, nil
		}
		if err != nil || len(record) != len(header) || len(lines) == maxLines {
			return nil, ErrDamaged
		}
		line, err := readLine(func(name string) string {
			if i, found := at[name]; found {
				return strings.TrimSpace(record[i])
			}
			return ""
		})
		if err != nil {
			return nil, err
		}
		lines = append(lines, line)
	}
}

func readLine(field func(string) string) (Line, error) {
	line := Line{Name: field("Module.name"), Maker: field("Module.Vendor.name")}
	ok := line.Name != ""
	number := func(name string, needed bool) (float64, bool) {
		text := strings.ReplaceAll(field(name), ",", ".")
		if text == "" {
			ok = ok && !needed
			return 0, false
		}
		value, err := strconv.ParseFloat(text, 64)
		ok = ok && err == nil && !math.IsNaN(value) && value >= 0 && value <= 100000
		return value, true
	}
	line.Row, _ = number("ModulesRack.row", true)
	line.Col, _ = number("ModulesRack.col", true)
	line.HP, _ = number("Module.te", true)
	line.DepthMM, _ = number("Module.depth", false)
	v5, has5 := number("Module.current5v", false)
	plus, hasPlus := number("Module.current_plus", false)
	minus, hasMinus := number("Module.current_min", false)
	switch strings.ToLower(field("Module.is_passive")) {
	case "1", "true":
		line.IsPassive = true
	}
	if !ok || line.Row < 1 || line.Row > 1000 || line.Row != math.Trunc(line.Row) || line.Col < 1 || line.HP <= 0 || line.HP > project.MaxRowHP || line.DepthMM > 1000 {
		return line, ErrDamaged
	}
	rail := func(value float64, has bool) *float64 {
		if !has {
			return nil
		}
		return &value
	}
	// A passive module takes nothing, whatever the file says.
	if !line.IsPassive && (hasPlus || hasMinus || has5) {
		// ModularGrid leaves +5 V empty for the many modules that take none; "unknown" would say "at least" for all of them.
		has5 = true
		line.Power = &project.Rails{Plus12Ma: rail(plus, hasPlus), Minus12Ma: rail(minus, hasMinus), Plus5Ma: rail(v5, has5)}
	}
	return line, nil
}
