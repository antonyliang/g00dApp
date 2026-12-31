package autostart

import (
	"testing"

	"golang.org/x/sys/windows/registry"
)

func TestMissingRegistryValueIsIgnored(t *testing.T) {
	if err := ignoreMissing(registry.ErrNotExist); err != nil {
		t.Fatal(err)
	}
}
