package desk

import (
	"errors"
	"fmt"
	"slices"
	"unicode/utf8"

	"github.com/devboy/stellwerk/internal/project"
)

// PutTag says a tag whole, with the cables that carry it: a new one, or how one that is there is to be from now on. At is
// the index of a new one among the tags; without it, it comes last. It is written as the tag of a rack is.
type PutTag struct {
	Tag project.Path `json:"tag"`
	At  *int         `json:"at,omitempty"`
}

// DropTag takes a tag away. Its cables stay.
type DropTag struct {
	Tag string `json:"tag"`
}

// whole is a tag with the cables that carry it.
func (d Desk) whole(t DeskTag) project.Path {
	on := []string{}
	for _, cable := range d.Cables {
		if slices.Contains(cable.Tags, t.ID) {
			on = append(on, cable.ID)
		}
	}
	return project.Path{ID: t.ID, Label: t.Label, Annotation: t.Annotation, Color: t.Color, ConnectionIDs: on}
}

// wear puts a tag on exactly these cables. Each cable names its tags in the order the desk has them.
func (d *Desk) wear(tag string, cables []string) {
	for i, cable := range d.Cables {
		var worn []string
		for _, t := range d.Tags {
			if t.ID == tag && slices.Contains(cables, cable.ID) || t.ID != tag && slices.Contains(cable.Tags, t.ID) {
				worn = append(worn, t.ID)
			}
		}
		d.Cables[i].Tags = worn
	}
}

func (o PutTag) apply(d *Desk) (DeskOp, error) {
	for _, id := range o.Tag.ConnectionIDs {
		if d.cable(id) < 0 {
			return DeskOp{}, missing("cable", id)
		}
	}
	said := DeskTag{ID: o.Tag.ID, Label: o.Tag.Label, Annotation: o.Tag.Annotation, Color: o.Tag.Color}
	back := DeskOp{DropTag: &DropTag{said.ID}}
	if at := d.tag(said.ID); at >= 0 {
		back = DeskOp{Tag: &PutTag{Tag: d.whole(d.Tags[at])}}
		d.Tags[at] = said
	} else {
		tags, err := insert(d.Tags, o.At, said)
		if err != nil {
			return DeskOp{}, err
		}
		d.Tags = tags
	}
	d.wear(said.ID, o.Tag.ConnectionIDs)
	return back, nil
}

func (o DropTag) apply(d *Desk) (DeskOp, error) {
	at := d.tag(o.Tag)
	if at < 0 {
		return DeskOp{}, missing("tag", o.Tag)
	}
	back := PutTag{Tag: d.whole(d.Tags[at]), At: &at}
	d.wear(o.Tag, nil)
	d.Tags = slices.Delete(d.Tags, at, at+1)
	// None at all is written as no list.
	if len(d.Tags) == 0 {
		d.Tags = nil
	}
	return DeskOp{Tag: &back}, nil
}

func (d Desk) validateTags() error {
	if len(d.Tags) > MaxTags {
		return fmt.Errorf("a desk holds up to %d tags", MaxTags)
	}
	ids := map[string]bool{}
	for _, t := range d.Tags {
		if !ValidID(t.ID) || ids[t.ID] {
			return fmt.Errorf("invalid or repeated tag %q", t.ID)
		}
		ids[t.ID] = true
		if !project.ValidColor(t.Color) {
			return fmt.Errorf("tag %s has an invalid colour", t.ID)
		}
		for _, text := range []string{t.Label, t.Annotation} {
			if len(text) > project.MaxTextBytes || !utf8.ValidString(text) {
				return errors.New("the words of a tag are too long")
			}
		}
	}
	for _, cable := range d.Cables {
		worn := map[string]bool{}
		for _, id := range cable.Tags {
			if !ids[id] || worn[id] {
				return fmt.Errorf("cable %s has no tag %q, or has it twice", cable.ID, id)
			}
			worn[id] = true
		}
	}
	return nil
}
