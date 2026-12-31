package util

import (
	"math"
	"testing"
)

func TestToFloat(t *testing.T) {
	for _, tc := range []struct {
		value any
		want  float64
	}{
		{3, 3}, {int64(4), 4}, {2.5, 2.5}, {" 1.5 ", 1.5},
		{"", 0}, {"text", 0}, {nil, 0},
		{"NaN", 0}, {"Inf", 0}, {"-Infinity", 0}, {"1e999", 0},
	} {
		if got := ToFloat(tc.value); got != tc.want {
			t.Errorf("ToFloat(%#v) = %v, want %v", tc.value, got, tc.want)
		}
	}
	if got := ToFloat(math.Inf(1)); !math.IsInf(got, 1) {
		t.Errorf("a float64 is returned as it is, got %v", got)
	}
}
