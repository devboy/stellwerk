package httpapi

import (
	"net/http"
	"testing"

	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/panelasset"
)

// newHandler serves one rack, with picture storage of its own unless one is given.
func newHandler(t *testing.T, rack app.Rack, store ...*panelasset.Store) http.Handler {
	t.Helper()
	if len(store) == 0 {
		own, err := panelasset.NewStore(t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		store = []*panelasset.Store{own}
	}
	return New(app.New(app.Ports{Rack: func(string) (app.Rack, error) { return rack, nil }, Pictures: store[0]}))
}
