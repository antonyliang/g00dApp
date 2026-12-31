package updater

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"g00dApp/internal/constants"
)

const (
	testTag  = "v99.10.0"
	payload  = "test release"
	redirect = "https://release-assets.githubusercontent.com/example?token=temporary"
)

func validMetadata() metadata {
	return metadata{
		Tag: testTag, Body: "Release notes",
		Assets: []asset{{
			Name: "g00dApp.exe", State: "uploaded", URL: constants.RepositoryURL + "/releases/download/" + testTag + "/g00dApp.exe",
			Size: int64(len(payload)), Digest: fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(payload))),
		}},
	}
}

func TestStableVersions(t *testing.T) {
	for current, want := range map[string]bool{"99.9.9": true, "99.10.0": false, "99.10.1": false, "100.0.0": false} {
		r, _, err := validMetadata().validate(current)
		if err != nil || r.Available != want || r.Version != "99.10.0" {
			t.Errorf("current %s got %+v, %v", current, r, err)
		}
	}
	for _, tag := range []string{"99.10.0", "v99.10", "v99.010.0", "v99.10.0-beta", "v99.10.0/../../other"} {
		m := validMetadata()
		m.Tag = tag
		if _, _, err := m.validate("100.0.0"); err == nil {
			t.Errorf("accepted %q", tag)
		}
	}
}

func TestRejectInvalidUpdateMetadata(t *testing.T) {
	for name, alter := range map[string]func(*metadata){
		"draft":            func(m *metadata) { m.Draft = true },
		"prerelease":       func(m *metadata) { m.Prerelease = true },
		"missing":          func(m *metadata) { m.Assets = nil },
		"duplicate":        func(m *metadata) { m.Assets = append(m.Assets, m.Assets[0]) },
		"different tag":    func(m *metadata) { m.Assets[0].URL = strings.Replace(m.Assets[0].URL, testTag, "v1.0.0", 1) },
		"external":         func(m *metadata) { m.Assets[0].URL = "https://example.com/g00dApp.exe" },
		"incomplete":       func(m *metadata) { m.Assets[0].State = "open" },
		"oversize":         func(m *metadata) { m.Assets[0].Size = maxAssetBytes + 1 },
		"missing checksum": func(m *metadata) { m.Assets[0].Digest = "" },
		"invalid checksum": func(m *metadata) { m.Assets[0].Digest = "sha256:" + strings.Repeat("x", 64) },
	} {
		t.Run(name, func(t *testing.T) {
			m := validMetadata()
			alter(&m)
			if _, _, err := m.validate("1.0.0"); err == nil {
				t.Fatal("accepted invalid metadata")
			}
		})
	}
}

type fakeTransport func(*http.Request) (*http.Response, error)

func (f fakeTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// Run the real HTTP redirect and validation logic entirely offline.
func fakeRelease(t *testing.T, location, data string) *int {
	t.Helper()
	requests := 0
	old := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = old })
	http.DefaultTransport = fakeTransport(func(req *http.Request) (*http.Response, error) {
		requests++
		response := &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Request: req}
		m := validMetadata()
		var body string
		switch req.URL.String() {
		case "https://api.github.com/repos/antonyliang/g00dApp/releases/latest":
			info, err := json.Marshal(m)
			if err != nil {
				t.Fatal(err)
			}
			body = string(info)
		case m.Assets[0].URL:
			response.StatusCode = http.StatusFound
			response.Header.Set("Location", location)
		case redirect:
			body = data
		default:
			t.Fatal("unexpected request", req.URL)
		}
		response.Body = io.NopCloser(strings.NewReader(body))
		return response, nil
	})
	return &requests
}

func TestCheckAndDownload(t *testing.T) {
	requests := fakeRelease(t, redirect, payload)
	r, err := Check(context.Background())
	if err != nil || !r.Available || r.Notes != "Release notes" || *requests != 1 {
		t.Fatal(r, err, *requests)
	}
	dir := t.TempDir()
	path, err := Download(context.Background(), r.Version, dir)
	if err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile(path)
	if err != nil || string(body) != payload || filepath.Dir(path) != dir || filepath.Ext(path) != ".exe" || *requests != 4 {
		t.Fatal(path, string(body), err, *requests)
	}
}

func TestDownloadFailuresLeaveNoStagedFiles(t *testing.T) {
	for _, tc := range []struct {
		name, version, location, content string
		requests                         int
	}{
		{"changed release", "99.9.9", redirect, payload, 1},
		{"wrong digest", "99.10.0", redirect, strings.ToUpper(payload), 3},
		{"truncated", "99.10.0", redirect, payload[:5], 3},
		{"extra bytes", "99.10.0", redirect, payload + "!", 3},
		{"untrusted location", "99.10.0", "https://release-assets.githubusercontent.com.example.com/download", payload, 2},
		{"insecure redirect", "99.10.0", "http://objects.githubusercontent.com/download", payload, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			requests := fakeRelease(t, tc.location, tc.content)
			dir := t.TempDir()
			path, err := Download(context.Background(), tc.version, dir)
			if err == nil || path != "" || *requests != tc.requests {
				t.Fatal(path, err, *requests)
			}
			if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
				t.Fatal(entries, err)
			}
		})
	}
}
