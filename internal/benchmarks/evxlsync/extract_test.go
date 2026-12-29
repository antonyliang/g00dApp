package evxlsync

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

func TestHTMLScriptPaths(t *testing.T) {
	tests := []struct {
		name     string
		html     string
		pagePath string
		want     []string
	}{
		{
			"root-relative links and bootstrap imports",
			`<link rel="modulepreload" href="/_app/immutable/entry/start.A1.js">
<link rel="modulepreload" href="/_app/immutable/chunks/B2.js">
<link rel="stylesheet" href="/_app/immutable/assets/0.css">
<script>Promise.all([import("/_app/immutable/entry/start.A1.js"), import('/_app/immutable/entry/app.C3.js')])</script>
<a href="https://example.com/x.js">external</a>`,
			"/",
			[]string{"/_app/immutable/entry/start.A1.js", "/_app/immutable/chunks/B2.js", "/_app/immutable/entry/app.C3.js"},
		},
		{
			"relative links resolved against the page",
			`<script src="/app-recovery.js"></script>
<link rel="modulepreload" href="./_app/immutable/entry/start.A1.js">
<script>import("../_app/immutable/entry/app.C3.js")</script>`,
			"/sub/page",
			[]string{"/app-recovery.js", "/sub/_app/immutable/entry/start.A1.js", "/_app/immutable/entry/app.C3.js"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := HTMLScriptPaths([]byte(tt.html), tt.pagePath); !slices.Equal(got, tt.want) {
				t.Errorf("got %v, want %v", got, tt.want)
			}
		})
	}
}

func TestRelativeImports(t *testing.T) {
	tests := []struct {
		name     string
		src      string
		fromPath string
		want     []string
	}{
		{
			"static, side-effect and dynamic imports",
			`import{_ as r}from"../chunks/A.js";import"./B.js";const n=()=>import('../nodes/0.C.js')`,
			"/_app/immutable/entry/app.X.js",
			[]string{"/_app/immutable/chunks/A.js", "/_app/immutable/entry/B.js", "/_app/immutable/nodes/0.C.js"},
		},
		{
			"vite preload dependency list, deduplicated, css skipped",
			`m.f=["../nodes/0.C.js","../chunks/A.js","../assets/T.css","../chunks/A.js"]`,
			"/_app/immutable/entry/app.X.js",
			[]string{"/_app/immutable/nodes/0.C.js", "/_app/immutable/chunks/A.js"},
		},
		{
			"template-literal specifier and sibling chunk",
			"import(`./D-e_f.js`)",
			"/_app/immutable/chunks/A.js",
			[]string{"/_app/immutable/chunks/D-e_f.js"},
		},
		{
			"bare and absolute specifiers ignored",
			`import"svelte";import"/abs.js";import"https://x/y.js"`,
			"/_app/a.js",
			[]string{},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := RelativeImports([]byte(tt.src), tt.fromPath); !slices.Equal(got, tt.want) {
				t.Errorf("got %v, want %v", got, tt.want)
			}
		})
	}
}

func TestUnvisited(t *testing.T) {
	visited := map[string]struct{}{"/a.js": {}}
	got := Unvisited([]string{"/b.js", "/a.js", "/c.js", "/b.js"}, visited)
	if want := []string{"/b.js", "/c.js"}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestCookTemplate(t *testing.T) {
	tests := []struct {
		name string
		raw  string
		want string
	}{
		{"plain text", `[{"a":"b"}]`, `[{"a":"b"}]`},
		{"backslash", `a\\b`, `a\b`},
		{"backtick, dollar and quotes", "\\` \\$ \\' \\\"", "` $ ' \""},
		{"control escapes", `\n\t\r\b\f\v`, "\n\t\r\b\f\v"},
		{"nul", `a\0b`, "a\x00b"},
		{"hex escape", `\x41\xe9`, "Aé"},
		{"unicode escape", `é道`, "é道"},
		{"code point escape", `\u{1F600}\u{41}`, "😀A"},
		{"surrogate pair", `😀`, "😀"},
		{"lone surrogate", `\uD83Dx`, "�x"},
		{"line continuation LF", "a\\\nb", "ab"},
		{"line continuation CRLF", "a\\\r\nb", "ab"},
		{"line continuation U+2028", "a\\ b", "ab"},
		{"raw CRLF normalised", "a\r\nb\rc", "a\nb\nc"},
		{"non-escape character", `\q\é`, "qé"},
		{"JSON escape survives cooking", `{"q":"a\\"b"}`, `{"q":"a\"b"}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := CookTemplate(tt.raw)
			if err != nil {
				t.Fatal(err)
			}
			if got != tt.want {
				t.Errorf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestCookTemplateErrors(t *testing.T) {
	for _, raw := range []string{`\`, `\x4`, `\xZZ`, `\u12`, `\u{}`, `\u{110000}`, `\u{12`, `\1`, `\01`} {
		if _, err := CookTemplate(raw); err == nil {
			t.Errorf("CookTemplate(%q) succeeded, want error", raw)
		}
	}
}

func TestExtractCatalog(t *testing.T) {
	src := readFixture(t, "catalog_chunk.js")
	entries, err := ExtractCatalog(src)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"Lemon Static Benchmark", "Lemon Static S2"}; !slices.Equal(entryNames(entries), want) {
		t.Errorf("names = %v, want %v", entryNames(entries), want)
	}
	if raw := string(entries[1].Raw); !strings.HasPrefix(raw, `{"benchmarkName":"Lemon Static S2","rankCalculation":`) {
		t.Errorf("raw JSON lost its key order: %.80s", raw)
	}
}

func TestExtractCatalogCooksEscapes(t *testing.T) {
	src := "x=1;const o=JSON.parse(`[{\"benchmarkName\":\"Tab\\\\tQuote\\\\\\\"\\u00e9\\`\",\"difficulties\":[{\"kovaaksBenchmarkId\":1}]}]`);export{o as c};"
	entries, err := ExtractCatalog([]byte(src))
	if err != nil {
		t.Fatal(err)
	}
	if want := "Tab\tQuote\"é`"; entries[0].Name != want {
		t.Errorf("name = %q, want %q", entries[0].Name, want)
	}
}

func TestExtractCatalogErrors(t *testing.T) {
	tests := []struct {
		name    string
		src     string
		wantErr string
	}{
		{"no catalog", "const o=JSON.parse(`[1]`);", "not found"},
		{"substitution", "JSON.parse(`[{\"benchmarkName\":\"${x}\"}]`)", "substitution"},
		{"unterminated", "JSON.parse(`[{\"benchmarkName\":\"A\"}]", "unterminated"},
		{"invalid JSON", "JSON.parse(`[{\"benchmarkName\":\"A\"`)", "decode list"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := ExtractCatalog([]byte(tt.src))
			if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
				t.Fatalf("err = %v, want containing %q", err, tt.wantErr)
			}
		})
	}
}

// literalChunk is how evxl.app has shipped the list since late 2026: a plain
// literal with packed categories, passed to a function that unpacks them.
const literalChunk = "function l(i){return i}const f=l([" +
	`{benchmarkName:"thundah \"TPT\"",rankCalculation:"tpt",customScenarios:!0,difficulties:[{difficultyName:"简单",kovaaksBenchmarkId:3e3,` +
	`rankColors:{白银:"#7d7d7d","白银Ⅱ":"#a9a7a7"},categories:'[["Clicking","#CC0000",[["Dynamic",2,"#F1C232"],["",3,"#E06666"]]]]',weight:.5}]},` +
	`{benchmarkName:"Unpacked",difficulties:[{kovaaksBenchmarkId:2,categories:[{categoryName:"A",subcategories:[]}]}]}` +
	"]);export{f as default};"

func TestExtractCatalogReadsAPlainLiteral(t *testing.T) {
	entries, err := ExtractCatalog([]byte(literalChunk))
	if err != nil {
		t.Fatal(err)
	}
	want := []Entry{
		{`thundah "TPT"`, []byte(`{"benchmarkName":"thundah \"TPT\"","rankCalculation":"tpt","customScenarios":true,"difficulties":[{"difficultyName":"简单","kovaaksBenchmarkId":3000,` +
			`"rankColors":{"白银":"#7d7d7d","白银Ⅱ":"#a9a7a7"},"categories":[{"categoryName":"Clicking","color":"#CC0000","subcategories":[` +
			`{"subcategoryName":"Dynamic","scenarioCount":2,"color":"#F1C232"},{"subcategoryName":"","scenarioCount":3,"color":"#E06666"}]}],"weight":0.5}]}`)},
		{"Unpacked", []byte(`{"benchmarkName":"Unpacked","difficulties":[{"kovaaksBenchmarkId":2,"categories":[{"categoryName":"A","subcategories":[]}]}]}`)},
	}
	if len(entries) != len(want) {
		t.Fatalf("got %d entries, want %d", len(entries), len(want))
	}
	for i := range want {
		if entries[i].Name != want[i].Name || string(entries[i].Raw) != string(want[i].Raw) {
			t.Errorf("entry %d:\n got %s\nwant %s", i, entries[i].Raw, want[i].Raw)
		}
	}
}

func TestExtractCatalogPassesOverOtherLists(t *testing.T) {
	others := `const a=[{"benchmarkName":"Aimbeast V2","difficulties":[{"difficultyName":"Easy"}]}],` +
		`b=[{benchmarkName:"Voltaic S5",dateAdded:"2025-05-30",difficultyCount:3}],c=[{benchmarkName:x.name}];`
	entries, err := ExtractCatalog([]byte(others + literalChunk))
	if err != nil || len(entries) != 2 {
		t.Fatalf("entries = %v, err = %v", entryNames(entries), err)
	}
	lists := `[{"benchmarkName":"Aimbeast V2","difficulties":[]}]`
	if _, err := ExtractCatalog([]byte(lists)); !errors.Is(err, ErrNoCatalog) {
		t.Errorf("err = %v, want ErrNoCatalog", err)
	}
}

func TestExtractCatalogRefusesUnknownPacking(t *testing.T) {
	src := `[{benchmarkName:"A",difficulties:[{kovaaksBenchmarkId:1,categories:'[["Clicking","#CC0000",[],"new"]]'}]}]`
	if _, err := ExtractCatalog([]byte(src)); err == nil || !strings.Contains(err.Error(), "expected 3 values") {
		t.Errorf("err = %v, want the tuple length rejected", err)
	}
}
