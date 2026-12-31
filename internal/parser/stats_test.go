package parser

import (
	"bytes"
	"encoding/binary"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"unicode/utf16"
)

func TestStatsFileSupportedEncodingsAndSections(t *testing.T) {
	text := "Kill,Timestamp,Target\r\n1,12:00:00.100,\"bot, quoted\"\r\n2,12:00:01.200,玩家\r\nWeapon,Shots,Hits\r\nrifle,10,5\r\n\r\nScore:,123\r\nDecimal:,12.5\r\nExponent:,1e3\r\nScenario:,玩家\r\nEmpty:,"
	var variants = []struct {
		name string
		data []byte
	}{{"utf8", []byte(text)}, {"utf8-bom", append([]byte{0xef, 0xbb, 0xbf}, []byte(text)...)}}
	for _, little := range []bool{true, false} {
		for _, bom := range []bool{true, false} {
			var data bytes.Buffer
			var order binary.ByteOrder = binary.BigEndian
			name := "utf16-be"
			if little {
				order = binary.LittleEndian
				name = "utf16-le"
			}
			if bom {
				binary.Write(&data, order, uint16(0xfeff))
				name += "-bom"
			}
			binary.Write(&data, order, utf16.Encode([]rune(text)))
			variants = append(variants, struct {
				name string
				data []byte
			}{name, data.Bytes()})
		}
	}
	for _, variant := range variants {
		t.Run(variant.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "stats.csv")
			os.WriteFile(path, variant.data, 0600)
			events, stats, err := ParseStatsFile(path)
			if err != nil {
				t.Fatal(err)
			}
			wantEvents := [][]string{{"1", "12:00:00.100", "bot, quoted"}, {"2", "12:00:01.200", "玩家"}}
			if !reflect.DeepEqual(events, wantEvents) {
				t.Fatalf("events=%+v", events)
			}
			want := map[string]any{"Score": 123, "Decimal": 12.5, "Exponent": float64(1000), "Scenario": "玩家", "Empty": ""}
			if !reflect.DeepEqual(stats, want) {
				t.Fatalf("stats=%+v want=%+v", stats, want)
			}
		})
	}
}

func TestStatsFileMalformedEmptyAndMissing(t *testing.T) {
	for _, tc := range []struct {
		name, content string
		bad           bool
	}{{"empty", "", false}, {"short", "x", false}, {"malformed csv", "1,12:00:00,\"unterminated", true}, {"final line", "Score:,12.5", false}} {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "stats.csv")
			os.WriteFile(path, []byte(tc.content), 0600)
			events, stats, err := ParseStatsFile(path)
			if (err != nil) != tc.bad {
				t.Fatalf("events=%+v stats=%+v err=%v", events, stats, err)
			}
			if tc.name == "final line" && stats["Score"] != 12.5 {
				t.Fatal(stats)
			}
		})
	}
	if _, _, err := ParseStatsFile(filepath.Join(t.TempDir(), "missing")); err == nil {
		t.Fatal("missing file accepted")
	}
}

func TestUTF8ReaderEmptyAndShortInputs(t *testing.T) {
	for _, data := range [][]byte{nil, []byte("a"), []byte("玩家"), {0xef, 0xbb, 0xbf}} {
		text, err := decodeText(data)
		if err != nil {
			t.Fatal(err)
		}
		got := []byte(text)
		want := bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})
		if !bytes.Equal(got, want) {
			t.Fatalf("got %q want %q", got, want)
		}
	}
}

func TestKillEventClassification(t *testing.T) {
	for _, tc := range []struct {
		row  []string
		want bool
	}{{nil, false}, {[]string{"1"}, false}, {[]string{"Weapon", "12:00:00"}, false}, {[]string{"1", "rifle"}, false}, {[]string{"1", "12:00:00.123"}, true}, {[]string{"1", "12:00:00"}, true}, {[]string{" 2 ", " 12:00:01 "}, true}} {
		if got := isKillEventRow(tc.row); got != tc.want {
			t.Fatalf("row=%q got=%v", tc.row, got)
		}
	}
}

func TestParseRealStatsFixture(t *testing.T) {
	entries, err := os.ReadDir(filepath.Join("..", "..", "testdata", "stats"))
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) == 0 {
		t.Fatal("missing fixture")
	}
	events, stats, err := ParseStatsFile(filepath.Join("..", "..", "testdata", "stats", entries[0].Name()))
	if err != nil {
		t.Fatal(err)
	}
	if stats["Scenario"] == nil || stats["Score"] == nil || len(events) == 0 {
		t.Fatalf("fixture sections missing stats=%+v events=%d", stats, len(events))
	}
}

func TestCoerce(t *testing.T) {
	for _, tc := range []struct {
		text string
		want any
	}{
		{"12", 12}, {"-3", -3}, {"1.5", 1.5}, {"1e3", 1000.0}, {"", ""}, {"Alpha", "Alpha"},
		{"NaN", "NaN"}, {"Inf", "Inf"}, {"-inf", "-inf"}, {"Infinity", "Infinity"}, {"1e999", "1e999"},
	} {
		if got := coerce(tc.text); got != tc.want {
			t.Errorf("coerce(%q) = %#v, want %#v", tc.text, got, tc.want)
		}
	}
}
