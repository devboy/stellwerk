package contract

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"reflect"
	"slices"
	"strings"
)

// Body splits a response into what is its JSON body and the revision that travels beside it.
func Body(response any) (body any, revision string) {
	body = response
	value := reflect.ValueOf(response)
	for i := range value.NumField() {
		switch value.Type().Field(i).Tag.Get("wire") {
		case "revision":
			revision = value.Field(i).String()
		case "body":
			body = value.Field(i).Interface()
		}
	}
	return body, revision
}

// PartPrefix begins the names of the blobs that are the further parts of an upload.
const PartPrefix = "part:"

// blobParts hands out the parts of an upload that came as blobs.
type blobParts struct {
	names []string
	blobs map[string][]byte
}

func (p *blobParts) Next() (string, io.Reader, error) {
	if len(p.names) == 0 {
		return "", nil, io.EOF
	}
	name := p.names[0]
	p.names = p.names[1:]
	return strings.TrimPrefix(name, PartPrefix), bytes.NewReader(p.blobs[name]), nil
}

// Dispatch runs an operation for a bridge without HTTP. params is the request as JSON, and blobs are its byte fields by
// their names, and the further parts of an upload by theirs behind PartPrefix.
func Dispatch(ctx context.Context, api API, name string, params []byte, blobs map[string][]byte) (any, error) {
	at := slices.IndexFunc(Operations, func(o Operation) bool { return o.Name == name })
	if at < 0 {
		return nil, Refuse(Unsupported, "There is no such operation.")
	}
	operation := Operations[at]
	request := reflect.New(operation.Request)
	if err := json.Unmarshal(params, request.Interface()); err != nil {
		return nil, Because(Malformed, err)
	}
	for i := range operation.Request.NumField() {
		label, _, _ := strings.Cut(operation.Request.Field(i).Tag.Get("json"), ",")
		if data, ok := blobs[label]; ok {
			request.Elem().Field(i).SetBytes(data)
		}
		if operation.Request.Field(i).Type == reflect.TypeFor[Parts]() {
			parts := &blobParts{blobs: blobs}
			for name := range blobs {
				if strings.HasPrefix(name, PartPrefix) {
					parts.names = append(parts.names, name)
				}
			}
			slices.Sort(parts.names)
			request.Elem().Field(i).Set(reflect.ValueOf(parts))
		}
	}
	response, err := operation.Call(ctx, api, request.Interface())
	var known *Error
	if err != nil && !errors.As(err, &known) {
		return nil, &Error{Kind: Storage, Message: "It did not work.", Cause: err}
	}
	return response, err
}
