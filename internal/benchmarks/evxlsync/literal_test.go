package evxlsync

import (
	"strings"
	"testing"
)

func TestLiteralToJSON(t *testing.T) {
	tests := []struct {
		name string
		src  string
		want string
	}{
		{"keys in any form", `{a:1,"b c":2,'d':3,$e_1:4,白银:5,7:6}`, `{"a":1,"b c":2,"d":3,"$e_1":4,"白银":5,"7":6}`},
		{"strings in any quotes", "[\"a'\",'b\"',`c`]", `["a'","b\"","c"]`},
		{"escapes", `["\u00e9\x41\n",'it\'s']`, `["éA\n","it's"]`},
		{"minified constants", `[!0,!1,true,false,null]`, `[true,false,true,false,null]`},
		{"minified numbers", `[3e3,.5,-2,1.50,0]`, `[3000,0.5,-2,1.5,0]`},
		{"whitespace and trailing commas", "[ { a : 1 , } ,\n 2 , ]", `[{"a":1},2]`},
		{"empty containers", `[[],{}]`, `[[],{}]`},
		{"text after the literal", `[1]);export{f as default};`, `[1]`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := LiteralToJSON(tt.src)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != tt.want {
				t.Errorf("got %s, want %s", got, tt.want)
			}
		})
	}
}

func TestLiteralToJSONErrors(t *testing.T) {
	for name, src := range map[string]string{
		"empty":             ``,
		"variable":          `[a]`,
		"call":              `[f()]`,
		"spread":            `[...a]`,
		"arithmetic":        `[1+2]`,
		"substitution":      "[`${a}`]",
		"unclosed array":    `[1`,
		"unclosed string":   `["a`,
		"missing value":     `{a}`,
		"elided element":    `[1,,2]`,
		"infinite number":   `[1e999]`,
		"excessive nesting": strings.Repeat("[", 1000),
	} {
		if got, err := LiteralToJSON(src); err == nil {
			t.Errorf("%s: got %s, want an error", name, got)
		}
	}
}
