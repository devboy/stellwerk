package project

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"slices"

	"gopkg.in/yaml.v3"
)

func DecodeYAML(data []byte) (Project, error) {
	var p Project
	dec := yaml.NewDecoder(bytes.NewReader(data))
	dec.KnownFields(true)
	if e := dec.Decode(&p); e != nil {
		return p, e
	}
	var extra any
	if e := dec.Decode(&extra); e == nil {
		return p, errors.New("multiple YAML documents are not allowed")
	} else if e != io.EOF {
		return p, e
	}
	Upgrade(&p)
	if _, e := Validate(p); e != nil {
		return p, e
	}
	return p, nil
}

func DecodeJSON(data []byte) (Project, error) {
	var p Project
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if e := d.Decode(&p); e != nil {
		return p, e
	}
	var extra any
	if e := d.Decode(&extra); e != io.EOF {
		return p, errors.New("trailing JSON data")
	}
	Upgrade(&p)
	if _, e := Validate(p); e != nil {
		return p, e
	}
	return p, nil
}

func EncodeYAML(p Project) ([]byte, error) { return yaml.Marshal(p) }

// Filed is a project as it is written into a file or a record of its own: without what only the running app needs.
func (p Project) Filed() Project {
	stamped := func(d Definition) bool { return d.AsShipped != "" }
	if !slices.ContainsFunc(p.Definitions, stamped) {
		return p
	}
	p.Definitions = slices.Clone(p.Definitions)
	for i := range p.Definitions {
		p.Definitions[i].AsShipped = ""
	}
	return p
}
