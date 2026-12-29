package steam

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"g00dApp/internal/constants"
	"g00dApp/internal/models"
)

func TestTokenizeVDFQuotedCommentsUnicodeAndEscapes(t *testing.T) {
	got, err := tokenizeVDF("// comment\n\"玩家//name\" { bare \"a\\\"b\\\\c\" } // tail")
	want := []vdfToken{{value: "玩家//name"}, {value: "{", brace: true}, {value: "bare"}, {value: `a"b\c`}, {value: "}", brace: true}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("tokens=%+v error=%v", got, err)
	}
	if _, err := tokenizeVDF(`"unterminated`); err == nil {
		t.Fatal("accepted malformed string")
	}
	if got, err := tokenizeVDF(" // only comment"); err != nil || len(got) != 0 {
		t.Fatalf("empty tokens=%+v err=%v", got, err)
	}
}

func TestParseLoginUsers(t *testing.T) {
	tests := []struct {
		name, text, id string
		bad            bool
	}{
		{name: "unicode and quoted slashes", text: `"users" { "123" { "PersonaName" "玩家//name" "MostRecent" "1" } }`, id: "123"},
		{name: "multiple users", text: "// lead\nusers { first { MostRecent 0 PersonaName old } second { nested { MostRecent 0 } MostRecent true PersonaName new } }", id: "second"},
		{name: "first matching user", text: `users { a { MostRecent 1 } b { MostRecent 1 } }`, id: "a"},
		{name: "no user", text: `users { a { MostRecent 0 } }`, bad: true},
		{name: "missing section", text: `other {}`, bad: true},
		{name: "missing brace", text: `users a`, bad: true},
		{name: "unfinished block", text: `users { a { MostRecent 1`, bad: true},
		{name: "unfinished string", text: `users { a { PersonaName "broken } }`, bad: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			id, err := parseLoginUsers(tc.text)
			if (err != nil) != tc.bad || id != tc.id {
				t.Fatalf("id=%q err=%v", id, err)
			}
		})
	}
}

func TestSteamIDResolutionPrecedence(t *testing.T) {
	t.Setenv(constants.EnvSteamIDVar, "env-id")
	if got := GetSteamID(models.Settings{SteamIDOverride: " explicit "}); got != "explicit" {
		t.Fatal(got)
	}
	if GetSteamID(models.Settings{}) != "env-id" {
		t.Fatal("environment override ignored")
	}
	t.Setenv(constants.EnvSteamIDVar, "")
	t.Setenv("HOME", t.TempDir())
	install := t.TempDir()
	os.MkdirAll(filepath.Join(install, "config"), 0700)
	os.WriteFile(filepath.Join(install, "config", "loginusers.vdf"), []byte(`users { "123" { PersonaName "玩家//name" MostRecent 1 } }`), 0600)
	s := models.Settings{SteamInstallDir: install}
	if GetSteamID(s) != "123" {
		t.Fatal("file resolution failed")
	}
}
