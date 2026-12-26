package httpapi

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
)

func csvRequest(t *testing.T, payload string) *http.Request {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, err := mw.CreateFormFile("file", "rack.csv")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = part.Write([]byte(payload)); err != nil {
		t.Fatal(err)
	}
	if err = mw.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/modulargrid/rack/preview", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func TestModularGridRackPreviewReadsASheetAndRefusesAnotherFile(t *testing.T) {
	const csv = "ModulesRack.row,ModulesRack.col,Module.name,Module.te\n1,2,Test,2\n"
	r := httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(r, csvRequest(t, csv))
	if r.Code != http.StatusOK || !bytes.Contains(r.Body.Bytes(), []byte(`"status":"missing"`)) {
		t.Fatalf("status=%d body=%s", r.Code, r.Body.String())
	}
	r = httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(r, csvRequest(t, "unknown,header\n"))
	if r.Code != http.StatusUnprocessableEntity {
		t.Fatalf("invalid CSV status=%d", r.Code)
	}
}
