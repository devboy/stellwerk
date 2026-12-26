// Package modulargridcsv parses the observed ModularGrid data-sheet export into
// metadata-only module drafts. It intentionally does not interpret rack placement.
package modulargridcsv

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"math"
	"strconv"
	"strings"
	"unicode/utf8"
)

var headers = []string{
	"ModulesRack.row", "ModulesRack.col", "Module.name", "Module.te",
	"Module.current5v", "Module.current_plus", "Module.current_min",
	"Module.depth", "Module.is_passive", "Module.vendor_id", "Module.id",
	"Module.Vendor.name",
}

type ModuleDraft struct {
	ModuleID     string   `json:"moduleId"`
	VendorID     *string  `json:"vendorId"`
	Manufacturer *string  `json:"manufacturer"`
	Model        string   `json:"model"`
	HP           float64  `json:"hp"`
	DepthMM      *float64 `json:"depthMm"`
	Current5V    *float64 `json:"current5v"`
	CurrentPlus  *float64 `json:"currentPlus"`
	CurrentMin   *float64 `json:"currentMin"`
	IsPassive    *bool    `json:"isPassive"`
	Occurrences  int      `json:"occurrences"`
	SourceRows   []int    `json:"sourceRows"`
}

type ConflictError struct {
	ModuleID string
	Rows     []int
	Fields   []string
}

func (e *ConflictError) Error() string {
	return fmt.Sprintf("Module.id %s has conflicting metadata", e.ModuleID)
}

// Parse reads only the official rack data-sheet header currently supported.
// Row/column values are ignored and never returned as placement information.
func Parse(data []byte) ([]ModuleDraft, error) {
	if !utf8.Valid(data) {
		return nil, errors.New("CSV is not valid UTF-8")
	}
	s := strings.TrimPrefix(string(data), "\ufeff")
	r := csv.NewReader(strings.NewReader(s))
	r.FieldsPerRecord = -1
	r.ReuseRecord = false
	h, err := r.Read()
	if err != nil {
		return nil, fmt.Errorf("read CSV header: %w", err)
	}
	if len(h) != len(headers) {
		return nil, errors.New("This is not a rack as ModularGrid exports it to CSV: its first line is different.")
	}
	for i := range headers {
		if strings.TrimSpace(h[i]) != headers[i] {
			return nil, errors.New("This is not a rack as ModularGrid exports it to CSV: its first line is different.")
		}
	}
	result := make([]ModuleDraft, 0)
	byID := make(map[string]int)
	firstRow := make(map[string]int)
	for line := 2; ; line++ {
		row, e := r.Read()
		if e == io.EOF {
			break
		}
		if e != nil {
			return nil, fmt.Errorf("CSV row %d: %w", line, e)
		}
		if len(row) != len(headers) {
			return nil, fmt.Errorf("CSV row %d has %d fields; expected %d", line, len(row), len(headers))
		}
		d, e := parseRow(row)
		if e != nil {
			return nil, fmt.Errorf("CSV row %d: %w", line, e)
		}
		if idx, ok := byID[d.ModuleID]; ok {
			if fields := differingFields(result[idx], d); len(fields) > 0 {
				return nil, &ConflictError{ModuleID: d.ModuleID, Rows: []int{firstRow[d.ModuleID], line}, Fields: fields}
			}
			result[idx].Occurrences++
			result[idx].SourceRows = append(result[idx].SourceRows, line)
		} else {
			d.SourceRows = []int{line}
			byID[d.ModuleID] = len(result)
			firstRow[d.ModuleID] = line
			result = append(result, d)
		}
	}
	return result, nil
}

func parseRow(r []string) (ModuleDraft, error) {
	id := strings.TrimSpace(r[10])
	if !positiveID(id) {
		return ModuleDraft{}, errors.New("invalid Module.id")
	}
	hp, err := number(r[3], false)
	if err != nil || hp == nil || *hp <= 0 || math.Trunc(*hp) != *hp {
		return ModuleDraft{}, errors.New("invalid Module.te HP")
	}
	d := ModuleDraft{ModuleID: id, Model: strings.TrimSpace(r[2]), HP: *hp, Occurrences: 1}
	if d.Model == "" {
		return ModuleDraft{}, errors.New("Module.name is required")
	}
	if v := strings.TrimSpace(r[9]); v != "" {
		if !positiveID(v) {
			return ModuleDraft{}, errors.New("invalid Module.vendor_id")
		}
		d.VendorID = &v
	}
	if v := strings.TrimSpace(r[11]); v != "" {
		d.Manufacturer = &v
	}
	for _, spec := range []struct {
		index int
		dst   **float64
		name  string
	}{{7, &d.DepthMM, "Module.depth"}, {4, &d.Current5V, "Module.current5v"}, {5, &d.CurrentPlus, "Module.current_plus"}, {6, &d.CurrentMin, "Module.current_min"}} {
		v, e := number(r[spec.index], true)
		if e != nil {
			return ModuleDraft{}, fmt.Errorf("invalid %s", spec.name)
		}
		*spec.dst = v
	}
	if v := strings.TrimSpace(r[8]); v != "" {
		b, e := strconv.ParseBool(strings.ToLower(v))
		if e != nil {
			return ModuleDraft{}, errors.New("invalid Module.is_passive")
		}
		d.IsPassive = &b
	}
	return d, nil
}
func number(s string, optional bool) (*float64, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		if optional {
			return nil, nil
		}
		return nil, errors.New("missing number")
	}
	v, e := strconv.ParseFloat(s, 64)
	if e != nil || math.IsNaN(v) || math.IsInf(v, 0) {
		return nil, errors.New("invalid number")
	}
	return &v, nil
}
func positiveID(s string) bool {
	if s == "" {
		return false
	}
	for _, c := range s {
		if c < '0' || c > '9' {
			return false
		}
	}
	v, e := strconv.ParseUint(s, 10, 64)
	return e == nil && v > 0
}
func differingFields(a, b ModuleDraft) []string {
	fields := make([]string, 0, 9)
	if !ptrString(a.VendorID, b.VendorID) {
		fields = append(fields, "vendorId")
	}
	if !ptrString(a.Manufacturer, b.Manufacturer) {
		fields = append(fields, "manufacturer")
	}
	if a.Model != b.Model {
		fields = append(fields, "model")
	}
	if a.HP != b.HP {
		fields = append(fields, "hp")
	}
	if !ptrFloat(a.DepthMM, b.DepthMM) {
		fields = append(fields, "depthMm")
	}
	if !ptrFloat(a.Current5V, b.Current5V) {
		fields = append(fields, "current5v")
	}
	if !ptrFloat(a.CurrentPlus, b.CurrentPlus) {
		fields = append(fields, "currentPlus")
	}
	if !ptrFloat(a.CurrentMin, b.CurrentMin) {
		fields = append(fields, "currentMin")
	}
	if !ptrBool(a.IsPassive, b.IsPassive) {
		fields = append(fields, "isPassive")
	}
	return fields
}

func ptrString(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}
func ptrFloat(a, b *float64) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}
func ptrBool(a, b *bool) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}
