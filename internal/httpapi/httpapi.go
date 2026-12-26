// Package httpapi serves the contract over HTTP. Every route follows from contract.Operations.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"mime/multipart"
	"net/http"
	"reflect"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/contract"
)

const (
	prefix = "/api/"
	// maxFormValue is the largest JSON part of a multipart form.
	maxFormValue = 4 << 20
)

// New serves every operation of the contract below /api/.
func New(api contract.API) http.Handler {
	mux := http.NewServeMux()
	for _, operation := range contract.Operations {
		serve := handler(api, operation)
		mux.Handle(operation.Method+" "+prefix+operation.Path, serve)
		if operation.PerRack() {
			mux.Handle(operation.Method+" "+prefix+contract.VersionPath+operation.Path, serve)
		}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		mux.ServeHTTP(w, r)
	})
}

// refusal is a request that does not even reach its operation.
type refusal struct {
	status int
	err    *contract.Error
}

func (r *refusal) Error() string { return r.err.Message }

func refuse(status int, kind contract.Kind, message string) error {
	return &refusal{status, contract.Refuse(kind, message)}
}

func unreadable(err error) error {
	if early := (*refusal)(nil); errors.As(err, &early) {
		return early
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return refuse(http.StatusRequestEntityTooLarge, contract.TooLarge, err.Error())
	}
	return refuse(http.StatusBadRequest, contract.Malformed, err.Error())
}

var statuses = map[contract.Kind]int{
	contract.Conflict:    http.StatusPreconditionFailed,
	contract.Elsewhere:   http.StatusConflict,
	contract.Invalid:     http.StatusUnprocessableEntity,
	contract.Missing:     http.StatusNotFound,
	contract.Locked:      http.StatusLocked,
	contract.Damaged:     http.StatusServiceUnavailable,
	contract.Storage:     http.StatusInternalServerError,
	contract.Unsupported: http.StatusNotImplemented,
	contract.Malformed:   http.StatusBadRequest,
	contract.TooLarge:    http.StatusRequestEntityTooLarge,
}

func fail(w http.ResponseWriter, operation string, err error) {
	var early *refusal
	if errors.As(err, &early) {
		writeJSON(w, early.status, early.err)
		return
	}
	var known *contract.Error
	if !errors.As(err, &known) {
		known = &contract.Error{Kind: contract.Storage, Message: "It did not work.", Cause: err}
	}
	if known.Cause != nil && (known.Kind == contract.Storage || known.Kind == contract.Damaged) {
		log.Printf("%s: %v: %v", operation, known.Message, known.Cause)
	}
	writeJSON(w, statuses[known.Kind], known)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func handler(api contract.API, operation contract.Operation) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		request := reflect.New(operation.Request)
		cleanup, err := read(w, r, operation, request.Elem())
		defer cleanup()
		if err != nil {
			fail(w, operation.Name, err)
			return
		}
		response, err := operation.Call(context.WithoutCancel(r.Context()), api, request.Interface())
		if err != nil {
			fail(w, operation.Name, err)
			return
		}
		write(w, operation, reflect.ValueOf(response))
	})
}

type field struct {
	value reflect.Value
	// kind and detail are the two halves of the wire tag.
	kind, detail string
}

func wired(of reflect.Value) (fields []field, plain bool) {
	for i := range of.NumField() {
		kind, detail, _ := strings.Cut(of.Type().Field(i).Tag.Get("wire"), ",")
		if kind == "" {
			plain = true
			continue
		}
		fields = append(fields, field{of.Field(i), kind, detail})
	}
	return fields, plain
}

func read(w http.ResponseWriter, r *http.Request, operation contract.Operation, into reflect.Value) (cleanup func(), err error) {
	cleanup = func() {}
	fields, plain := wired(into)
	headers := map[string]string{"revision": r.Header.Get("If-Match"), "made-in": r.Header.Get(MadeInHeader), "rack": r.PathValue("rack")}
	for _, f := range fields {
		if f.kind == "revision" && headers[f.kind] == "" {
			return cleanup, refuse(http.StatusPreconditionRequired, contract.Malformed, "If-Match header is required")
		}
	}
	if operation.Method != http.MethodGet {
		r.Body = http.MaxBytesReader(w, r.Body, operation.Limit)
		var parts []field
		for _, f := range fields {
			switch f.kind {
			case "raw":
				err = readRaw(r, f)
			case "body":
				err = decodeStrictly(r.Body, f.value.Addr().Interface())
			case "part", "parts":
				parts = append(parts, f)
			}
			if err != nil {
				return cleanup, unreadable(err)
			}
		}
		if len(parts) > 0 {
			if cleanup, err = readParts(r, parts); err != nil {
				return cleanup, err
			}
		} else if plain {
			if err := decodeStrictly(r.Body, into.Addr().Interface()); err != nil {
				return cleanup, unreadable(err)
			}
		}
	}
	// What the address and the headers say counts, whatever a body claims.
	for _, f := range fields {
		if value, ok := headers[f.kind]; ok {
			f.value.SetString(value)
		}
	}
	return cleanup, nil
}

// MadeInHeader names the version an edit was made in.
const MadeInHeader = "X-Stellwerk-Version"

var yamlTypes = []string{"application/yaml", "application/x-yaml", "text/yaml"}

func readRaw(r *http.Request, f field) error {
	accepted := []string{f.detail}
	if f.detail == yamlTypes[0] {
		accepted = yamlTypes
	}
	if mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || !slices.Contains(accepted, mediaType) {
		return refuse(http.StatusUnsupportedMediaType, contract.Malformed, "Content-Type must be "+f.detail)
	}
	data, err := io.ReadAll(r.Body)
	if err != nil {
		return unreadable(err)
	}
	f.value.SetBytes(data)
	return nil
}

func decodeStrictly(r io.Reader, into any) error {
	d := json.NewDecoder(r)
	d.DisallowUnknownFields()
	if err := d.Decode(into); err != nil {
		return err
	}
	if err := d.Decode(&struct{}{}); err != io.EOF {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			return err
		}
		return errors.New("request must contain one JSON value")
	}
	return nil
}

// readParts fills each declared part exactly once. A field for further parts takes all that follow the declared ones.
func readParts(r *http.Request, fields []field) (func(), error) {
	cleanup := func() {}
	form, err := r.MultipartReader()
	if err != nil {
		return cleanup, unreadable(err)
	}
	declared := map[string]field{}
	var rest reflect.Value
	for _, f := range fields {
		if f.kind == "parts" {
			rest = f.value
		} else {
			declared[f.detail] = f
		}
	}
	seen := map[string]bool{}
	for {
		if rest.IsValid() && len(seen) == len(declared) {
			rest.Set(reflect.ValueOf(&remaining{form}))
			return cleanup, nil
		}
		part, err := form.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return cleanup, unreadable(err)
		}
		f, ok := declared[part.FormName()]
		if !ok || seen[part.FormName()] {
			return cleanup, refuse(http.StatusBadRequest, contract.Malformed, "unexpected or repeated multipart field "+part.FormName())
		}
		seen[part.FormName()] = true
		if err := readPart(part, f.value); err != nil {
			return cleanup, unreadable(err)
		}
	}
	for name := range declared {
		if !seen[name] {
			return cleanup, refuse(http.StatusBadRequest, contract.Malformed, "multipart field "+name+" is required")
		}
	}
	return cleanup, nil
}

func readPart(part *multipart.Part, into reflect.Value) error {
	if into.Kind() == reflect.Slice && into.Type().Elem().Kind() == reflect.Uint8 {
		if part.FileName() == "" {
			return errors.New(part.FormName() + " must be a file")
		}
		data, err := io.ReadAll(part)
		into.SetBytes(data)
		return err
	}
	return decodeStrictly(io.LimitReader(part, maxFormValue), into.Addr().Interface())
}

type remaining struct{ form *multipart.Reader }

func (p *remaining) Next() (string, io.Reader, error) {
	part, err := p.form.NextPart()
	if err != nil {
		return "", nil, err
	}
	return part.FormName(), part, nil
}

func write(w http.ResponseWriter, operation contract.Operation, response reflect.Value) {
	status := http.StatusOK
	if operation.Created {
		status = http.StatusCreated
	}
	switch value := response.Interface().(type) {
	case contract.None:
		w.WriteHeader(http.StatusNoContent)
		return
	case contract.File:
		w.Header().Set("Content-Type", value.MediaType)
		w.Header().Set("Content-Disposition", `attachment; filename="`+value.Name+`"`)
		w.WriteHeader(status)
		_, _ = w.Write(value.Content)
		return
	}
	body, revision := contract.Body(response.Interface())
	if revision != "" {
		w.Header().Set("ETag", revision)
	}
	writeJSON(w, status, body)
}
