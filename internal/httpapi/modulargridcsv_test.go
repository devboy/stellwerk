package httpapi

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
)

func csvRequest(t *testing.T, payload string) *http.Request {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, err := mw.CreateFormFile("file", "modules.csv")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = part.Write([]byte(payload)); err != nil {
		t.Fatal(err)
	}
	if err = mw.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/modulargrid/csv/preview", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func TestModularGridCSVPreviewReturnsDraftsNotPlacement(t *testing.T) {
	const csv = "ModulesRack.row,ModulesRack.col,Module.name,Module.te,Module.current5v,Module.current_plus,Module.current_min,Module.depth,Module.is_passive,Module.vendor_id,Module.id,Module.Vendor.name\n1,2,Test,2,0,,,,true,3,4,Maker\n"
	r := httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(r, csvRequest(t, csv))
	if r.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", r.Code, r.Body.String())
	}
	var response struct {
		Modules []map[string]any `json:"modules"`
	}
	if err := json.Unmarshal(r.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	got := response.Modules
	if len(got) != 1 || got[0]["moduleId"] != "4" || got[0]["current5v"] != float64(0) || got[0]["currentPlus"] != nil || got[0]["occurrences"] != float64(1) {
		t.Fatalf("unexpected response: %#v", got)
	}
	if _, ok := got[0]["row"]; ok {
		t.Fatalf("placement leaked: %#v", got[0])
	}
}

func TestModularGridCSVPreviewRequiresFileAndRejectsInvalidCSV(t *testing.T) {
	r := httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(r, httptest.NewRequest(http.MethodPost, "/api/modulargrid/csv/preview", nil))
	if r.Code != http.StatusBadRequest {
		t.Fatalf("missing file status=%d", r.Code)
	}
	r = httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(r, csvRequest(t, "unknown,header\n"))
	if r.Code != http.StatusUnprocessableEntity {
		t.Fatalf("invalid CSV status=%d", r.Code)
	}
	const header = "ModulesRack.row,ModulesRack.col,Module.name,Module.te,Module.current5v,Module.current_plus,Module.current_min,Module.depth,Module.is_passive,Module.vendor_id,Module.id,Module.Vendor.name\n"
	r = httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(r, csvRequest(t, header+"1,1,One,2,,,,,false,1,7,V\n2,2,Two,2,,,,,false,1,7,V\n"))
	if r.Code != http.StatusUnprocessableEntity || !bytes.Contains(r.Body.Bytes(), []byte(`"conflicts"`)) || !bytes.Contains(r.Body.Bytes(), []byte(`"moduleId":"7"`)) {
		t.Fatalf("conflict response status=%d body=%s", r.Code, r.Body.String())
	}
}
