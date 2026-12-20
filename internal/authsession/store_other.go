//go:build !windows

package authsession

import "errors"

var errUnsupported = errors.New("secure auth session storage is only available on Windows")

func Save(string, []byte) error   { return errUnsupported }
func Load(string) ([]byte, error) { return nil, errUnsupported }
func Clear(string) error          { return errUnsupported }
