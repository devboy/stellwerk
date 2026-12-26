//go:build js && wasm

// Command stellwerk-wasm is the browser core: it takes operations from the page's worker and keeps nothing itself
// but what the site ships. The worker gives it what the browser keeps, and keeps what it writes.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"syscall/js"

	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
)

var core browser.Core

func bytesOf(v js.Value) []byte {
	b := make([]byte, v.Get("length").Int())
	js.CopyBytesToGo(b, v)
	return b
}

func array(data []byte) js.Value {
	a := js.Global().Get("Uint8Array").New(len(data))
	js.CopyBytesToJS(a, data)
	return a
}

// await waits for a promise. It may only be used off the goroutine that JavaScript calls on.
func await(promise js.Value) (js.Value, error) {
	done, failed := make(chan js.Value, 1), make(chan error, 1)
	then := js.FuncOf(func(_ js.Value, args []js.Value) any { done <- args[0]; return nil })
	catch := js.FuncOf(func(_ js.Value, args []js.Value) any {
		failed <- errors.New(args[0].Call("toString").String())
		return nil
	})
	defer then.Release()
	defer catch.Release()
	promise.Call("then", then, catch)
	select {
	case value := <-done:
		return value, nil
	case err := <-failed:
		return js.Value{}, err
	}
}

// store is what the worker reads from the browser's database.
type store struct{ host js.Value }

func (s store) Record(name string) ([]byte, error) {
	value, err := await(s.host.Call("record", name))
	if err != nil || value.IsUndefined() {
		return nil, err
	}
	return []byte(value.String()), nil
}

func (s store) Names() ([]string, error) {
	value, err := await(s.host.Call("names"))
	if err != nil {
		return nil, err
	}
	names := make([]string, value.Length())
	for i := range names {
		names[i] = value.Index(i).String()
	}
	return names, nil
}

func (s store) Picture(path string) ([]byte, error) {
	value, err := await(s.host.Call("picture", path))
	if err != nil {
		return nil, err
	}
	if value.IsUndefined() {
		return nil, fs.ErrNotExist
	}
	return bytesOf(value), nil
}

func failure(err error) map[string]any {
	var known *contract.Error
	if !errors.As(err, &known) {
		known = contract.Because(contract.Storage, err)
	}
	data, _ := json.Marshal(known)
	return map[string]any{"error": string(data)}
}

// shipped is the site's library and gear, which the worker reads file by file and keeps as it first came.
type shipped struct{ host js.Value }

func (s shipped) asked(into any, method string, args ...any) error {
	value, err := await(s.host.Call(method, args...))
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(value.String()), into)
}

func (s shipped) Index() (entries []library.Entry, err error) {
	return entries, s.asked(&entries, "index")
}

func (s shipped) Modules(ids []string) (library.Library, error) {
	wanted := make([]any, len(ids))
	for i, id := range ids {
		wanted[i] = id
	}
	var answer struct {
		Modules library.Library `json:"modules"`
		Problem string          `json:"problem"`
	}
	if err := s.asked(&answer, "modules", js.ValueOf(wanted)); err != nil {
		return nil, err
	}
	if answer.Problem != "" {
		return answer.Modules, &library.Unavailable{Problem: answer.Problem}
	}
	return answer.Modules, nil
}

// Gear is fetched whole when a desk with gear is first saved.
func (s shipped) Gear() (devices []gear.Gear, err error) { return devices, s.asked(&devices, "gear") }

// open takes the first rack as JSON, and what the site ships: its index(), modules(ids) and gear() give promises of JSON.
func open(_ js.Value, args []js.Value) any {
	if err := json.Unmarshal(bytesOf(args[0]), &core.First); err != nil {
		return failure(err)
	}
	core.Library, core.Gear = shipped{args[1]}, shipped{args[1]}
	return nil
}

func run(operation string, params []byte, blobs map[string][]byte, kept store) map[string]any {
	response, changed, err := core.Call(context.Background(), operation, params, blobs, kept)
	if err != nil {
		return failure(err)
	}
	records, pictures := map[string]any{}, map[string]any{}
	for name, data := range changed.Records {
		if data == nil {
			records[name] = nil
		} else {
			records[name] = string(data)
		}
	}
	for path, data := range changed.Pictures {
		pictures[path] = array(data)
	}
	out := map[string]any{"records": records, "pictures": pictures}
	switch value := response.(type) {
	case contract.None:
	case contract.File:
		out["file"] = map[string]any{"name": value.Name, "mediaType": value.MediaType, "content": array(value.Content)}
	default:
		body, revision := contract.Body(value)
		data, err := json.Marshal(body)
		if err != nil {
			return failure(err)
		}
		out["value"], out["revision"] = string(data), revision
	}
	return out
}

// call takes an operation, its request as JSON, its byte fields, and the host that reads what the browser keeps. It
// gives a promise of the answer.
func call(_ js.Value, args []js.Value) any {
	blobs := map[string][]byte{}
	for keys, i := js.Global().Get("Object").Call("keys", args[2]), 0; i < keys.Length(); i++ {
		name := keys.Index(i).String()
		blobs[name] = bytesOf(args[2].Get(name))
	}
	operation, params, kept := args[0].String(), []byte(args[1].String()), store{args[3]}
	var executor js.Func
	executor = js.FuncOf(func(_ js.Value, settle []js.Value) any {
		resolve := settle[0]
		go func() {
			defer executor.Release()
			resolve.Invoke(run(operation, params, blobs, kept))
		}()
		return nil
	})
	return js.Global().Get("Promise").New(executor)
}

func main() {
	js.Global().Set("stellwerkCore", map[string]any{"open": js.FuncOf(open), "call": js.FuncOf(call)})
	select {}
}
