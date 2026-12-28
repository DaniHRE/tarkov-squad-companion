//go:build !windows || dev

package main

func startMapHotkey(func(uint32, string)) (func(), error) { return nil, nil }
func bringMapWindowToFront(uint32) error                  { return nil }
