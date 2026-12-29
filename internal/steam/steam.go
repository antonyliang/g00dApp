package steam

import (
	"fmt"
	"os"
	"path/filepath"
	"g00dApp/internal/constants"
	"g00dApp/internal/models"
	"g00dApp/internal/settings"
	"strings"
)

// GetSteamID resolves the SteamID to use for Kovaak's API calls.
// Priority order:
// 1) settings override (Advanced)
// 2) environment variable override (e.g., dev containers/CI)
// 3) loginusers.vdf MostRecent user
func GetSteamID(s models.Settings) string {
	// Priority 1: explicit override in settings (Advanced)
	if v := strings.TrimSpace(s.SteamIDOverride); v != "" {
		return v
	}

	// Priority 2: environment variable override (useful for dev containers/CI)
	if env := settings.GetEnv(constants.EnvSteamIDVar); strings.TrimSpace(env) != "" {
		return strings.TrimSpace(env)
	}

	// Priority 3: parse Steam's loginusers.vdf to find MostRecent user
	loginUsersPath := steamLoginUsersPath(s)
	id, err := parseMostRecentUser(loginUsersPath)
	if err != nil {
		return ""
	}
	return id
}

// steamLoginUsersPath builds the expected path to Steam's loginusers.vdf using settings.
func steamLoginUsersPath(s models.Settings) string {
	steamDir := settings.ExpandPathPlaceholders(s.SteamInstallDir)
	// Compose path to config/loginusers.vdf (use OS-specific separator)
	return filepath.Join(steamDir, "config", "loginusers.vdf")
}

// parseMostRecentUser parses the Valve KeyValues (VDF) loginusers file and returns
// the SteamID64 of the entry marked with MostRecent = 1.
func parseMostRecentUser(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return parseLoginUsers(string(data))
}

type vdfToken struct {
	value string
	brace bool
}

// tokenizeVDF recognizes comments only outside strings and preserves UTF-8.
func tokenizeVDF(text string) ([]vdfToken, error) {
	var tokens []vdfToken
	for i := 0; i < len(text); {
		switch text[i] {
		case ' ', '\t', '\r', '\n':
			i++
		case '/':
			if i+1 < len(text) && text[i+1] == '/' {
				for i < len(text) && text[i] != '\n' {
					i++
				}
				continue
			}
			fallthrough
		default:
			start := i
			for i < len(text) && !strings.ContainsRune(" \t\r\n{}\"", rune(text[i])) {
				if text[i] == '/' && i+1 < len(text) && text[i+1] == '/' {
					break
				}
				i++
			}
			tokens = append(tokens, vdfToken{value: text[start:i]})
		case '{', '}':
			tokens = append(tokens, vdfToken{value: text[i : i+1], brace: true})
			i++
		case '"':
			i++
			var value strings.Builder
			closed := false
			for i < len(text) {
				ch := text[i]
				i++
				if ch == '"' {
					closed = true
					break
				}
				if ch == '\\' && i < len(text) && (text[i] == '"' || text[i] == '\\') {
					ch = text[i]
					i++
				}
				value.WriteByte(ch)
			}
			if !closed {
				return nil, fmt.Errorf("unterminated VDF string")
			}
			tokens = append(tokens, vdfToken{value: value.String()})
		}
	}
	return tokens, nil
}

// parseLoginUsers is independent of disk/environment. Token order is retained
// so multiple MostRecent entries preserve Steam's first-match behavior.
func parseLoginUsers(text string) (string, error) {
	tokens, err := tokenizeVDF(text)
	if err != nil {
		return "", err
	}
	start := -1
	for i, t := range tokens {
		if !t.brace && strings.EqualFold(strings.TrimSpace(t.value), "users") {
			start = i + 1
			break
		}
	}
	if start < 0 {
		return "", fmt.Errorf("'users' section not found")
	}
	if start >= len(tokens) || !tokens[start].brace || tokens[start].value != "{" {
		return "", fmt.Errorf("missing '{' after users")
	}
	for i := start + 1; i < len(tokens); {
		key := tokens[i]
		i++
		if key.brace {
			if key.value == "}" {
				break
			}
			return "", fmt.Errorf("unexpected user block")
		}
		if i >= len(tokens) || !tokens[i].brace || tokens[i].value != "{" {
			return "", fmt.Errorf("missing user block")
		}
		i++
		depth := 1
		recent := ""
		for depth > 0 && i < len(tokens) {
			token := tokens[i]
			i++
			if token.brace {
				if token.value == "{" {
					depth++
				} else {
					depth--
				}
				continue
			}
			if i >= len(tokens) {
				return "", fmt.Errorf("missing VDF value")
			}
			value := tokens[i]
			i++
			if value.brace {
				if value.value != "{" {
					return "", fmt.Errorf("missing VDF value")
				}
				depth++
				continue
			}
			if depth != 1 {
				continue
			}
			if strings.EqualFold(strings.TrimSpace(token.value), "mostrecent") {
				recent = strings.TrimSpace(value.value)
			}
		}
		if depth != 0 {
			return "", fmt.Errorf("unterminated user block")
		}
		if recent == "1" || strings.EqualFold(recent, "true") {
			return key.value, nil
		}
	}
	return "", fmt.Errorf("no user with MostRecent = 1 found")
}
