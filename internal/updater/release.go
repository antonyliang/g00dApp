package updater

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"go/version"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"g00dApp/internal/constants"
)

const (
	maxMetadataBytes = 1 << 20
	maxAssetBytes    = 128 << 20
	assetName        = constants.AppName + ".exe"
)

// Match scripts/product.mjs. Do not follow prerelease or non-version tags.
var stableTag = regexp.MustCompile(`^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`)

type Release struct {
	Version   string `json:"version"`
	Available bool   `json:"available"`
	Notes     string `json:"notes"`
}

type asset struct {
	Name   string `json:"name"`
	URL    string `json:"browser_download_url"`
	State  string `json:"state"`
	Size   int64  `json:"size"`
	Digest string `json:"digest"`
}

type metadata struct {
	Tag        string  `json:"tag_name"`
	Body       string  `json:"body"`
	Draft      bool    `json:"draft"`
	Prerelease bool    `json:"prerelease"`
	Assets     []asset `json:"assets"`
}

func (m metadata) validate(current string) (Release, asset, error) {
	if m.Draft || m.Prerelease || !stableTag.MatchString(m.Tag) {
		return Release{}, asset{}, errors.New("GitHub did not return a stable release")
	}
	latest := strings.TrimPrefix(m.Tag, "v")
	// Go's version package compares three-part numeric releases numerically.
	r := Release{Version: latest, Notes: m.Body, Available: version.Compare("go"+latest, "go"+current) > 0}
	if !r.Available {
		return r, asset{}, nil
	}

	var exe asset
	for _, a := range m.Assets {
		if a.Name == assetName {
			if exe.Name != "" {
				return Release{}, asset{}, errors.New("GitHub returned duplicate update files")
			}
			exe = a
		}
	}
	expectedURL := constants.RepositoryURL + "/releases/download/" + m.Tag + "/" + assetName
	if exe.URL != expectedURL || exe.State != "uploaded" || exe.Size <= 0 || exe.Size > maxAssetBytes {
		return Release{}, asset{}, errors.New("the release is missing a valid Windows executable")
	}
	if !validDigest.MatchString(exe.Digest) {
		return Release{}, asset{}, errors.New("GitHub did not provide a valid SHA-256 checksum for this update")
	}
	return r, exe, nil
}

var validDigest = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)

func allowAssetRedirect(req *http.Request, via []*http.Request) error {
	u := req.URL
	if len(via) > 0 && len(via) < 4 && via[0].URL.Host == "github.com" && u.Scheme == "https" && u.User == nil {
		switch u.Host {
		case "release-assets.githubusercontent.com", "objects.githubusercontent.com":
			return nil
		}
	}
	return errors.New("unexpected redirect from GitHub")
}

func get(ctx context.Context, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", constants.AppName+"/"+constants.AppVersion)
	client := &http.Client{CheckRedirect: allowAssetRedirect}
	resp, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		// Never surface signed redirect URLs in the UI.
		return nil, errors.New("could not connect to GitHub to retrieve the update")
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, fmt.Errorf("GitHub returned HTTP %d when requesting the update", resp.StatusCode)
	}
	return resp.Body, nil
}

func latestRelease(ctx context.Context) (Release, asset, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	repo := strings.TrimPrefix(constants.RepositoryURL, "https://github.com/")
	body, err := get(ctx, "https://api.github.com/repos/"+repo+"/releases/latest")
	if err != nil {
		return Release{}, asset{}, err
	}
	defer body.Close()
	raw, err := io.ReadAll(io.LimitReader(body, maxMetadataBytes+1))
	var m metadata
	if err != nil || len(raw) > maxMetadataBytes || json.Unmarshal(raw, &m) != nil {
		return Release{}, asset{}, errors.New("could not read the release information from GitHub")
	}
	return m.validate(constants.AppVersion)
}

// Check uses the same public release feed as Download, without fetching the executable.
func Check(ctx context.Context) (Release, error) {
	r, _, err := latestRelease(ctx)
	return r, err
}

// Download rechecks availability and pins the executable to the version that
// the user saw. The caller owns the resulting verified file.
func Download(ctx context.Context, expectedVersion string, dir string) (string, error) {
	r, exe, err := latestRelease(ctx)
	if err != nil {
		return "", err
	}
	if !r.Available || r.Version != expectedVersion {
		return "", errors.New("this update is no longer available. Check for updates again")
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	body, err := get(ctx, exe.URL)
	if err != nil {
		return "", err
	}
	defer body.Close()

	file, err := os.CreateTemp(dir, "."+constants.AppName+"-update-*.exe")
	if err != nil {
		return "", fmt.Errorf("cannot stage the update in the app folder: %w", err)
	}
	hash := sha256.New()
	n, copyErr := io.Copy(io.MultiWriter(file, hash), io.LimitReader(body, exe.Size+1))
	closeErr := file.Close()
	if err := errors.Join(copyErr, closeErr, ctx.Err()); err != nil {
		os.Remove(file.Name())
		return "", fmt.Errorf("could not save the update: %w", err)
	}
	if n != exe.Size || fmt.Sprintf("sha256:%x", hash.Sum(nil)) != exe.Digest {
		os.Remove(file.Name())
		return "", errors.New("the update failed size or SHA-256 verification")
	}
	return file.Name(), nil
}
