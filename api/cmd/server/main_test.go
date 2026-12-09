package main

import "testing"

func TestStubPaymentsOnlyOnLoopbackByDefault(t *testing.T) {
	for addr, want := range map[string]bool{
		"127.0.0.1:8090": true, "localhost:8090": true, "[::1]:8090": true,
		":8090": false, "0.0.0.0:8090": false, "10.0.0.5:8090": false,
	} {
		got, err := stubPaymentsEnabled(addr, "")
		if err != nil || got != want {
			t.Errorf("%s: %v %v, want %v", addr, got, err, want)
		}
	}
	if _, err := stubPaymentsEnabled("127.0.0.1:1", "yes"); err == nil {
		t.Error("unknown setting accepted")
	}
}
