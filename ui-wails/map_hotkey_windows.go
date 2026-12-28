//go:build windows && !dev

package main

import (
	"fmt"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	wmInput                        = 0x00FF
	wmQuit                         = 0x0012
	ridevInputSink                 = 0x00000100
	ridInput                       = 0x10000003
	trimInput                      = 0
	trimInputSink                  = 1
	trimKeyboard                   = 1
	trimKeyboardBreak              = 1
	vkM                            = 0x4D
	processQueryLimitedInformation = 0x1000
)

type rawInputDevice struct {
	UsagePage, Usage uint16
	Flags            uint32
	Target           windows.Handle
}
type rawInputHeader struct {
	Type, Size     uint32
	Device, WParam uintptr
}
type rawKeyboard struct {
	MakeCode, Flags, Reserved, VKey uint16
	Message, Extra                  uint32
}
type rawInput struct {
	Header   rawInputHeader
	Keyboard rawKeyboard
}
type msg struct {
	Window         windows.Handle
	Message        uint32
	WParam, LParam uintptr
	Time           uint32
	X, Y           int32
	Private        uint32
}
type wndClassEx struct {
	Size, Style                        uint32
	WndProc                            uintptr
	ClassExtra, WindowExtra            int32
	Instance, Icon, Cursor, Background windows.Handle
	MenuName, ClassName                *uint16
	SmallIcon                          windows.Handle
}
type rawMapKeyEvent struct {
	pid   uint32
	image string
}

var (
	user32                = windows.NewLazySystemDLL("user32.dll")
	kernel32              = windows.NewLazySystemDLL("kernel32.dll")
	registerClassEx       = user32.NewProc("RegisterClassExW")
	createWindowEx        = user32.NewProc("CreateWindowExW")
	registerRawInput      = user32.NewProc("RegisterRawInputDevices")
	getRawInputData       = user32.NewProc("GetRawInputData")
	getMessage            = user32.NewProc("GetMessageW")
	peekMessage           = user32.NewProc("PeekMessageW")
	translateMessage      = user32.NewProc("TranslateMessage")
	dispatchMessage       = user32.NewProc("DispatchMessageW")
	destroyWindow         = user32.NewProc("DestroyWindow")
	defWindowProc         = user32.NewProc("DefWindowProcW")
	getForegroundWindow   = user32.NewProc("GetForegroundWindow")
	getWindowProcessID    = user32.NewProc("GetWindowThreadProcessId")
	openProcess           = kernel32.NewProc("OpenProcess")
	queryFullProcessImage = kernel32.NewProc("QueryFullProcessImageNameW")
	closeHandle           = kernel32.NewProc("CloseHandle")
	postThreadMessage     = user32.NewProc("PostThreadMessageW")
	postMessage           = user32.NewProc("PostMessageW")
	findWindowEx          = user32.NewProc("FindWindowExW")
	showWindow            = user32.NewProc("ShowWindow")
	setForegroundWindow   = user32.NewProc("SetForegroundWindow")
	getCurrentThreadID    = kernel32.NewProc("GetCurrentThreadId")
	getModuleHandle       = kernel32.NewProc("GetModuleHandleW")
	mapHotkeyWndProc      = windows.NewCallback(mapHotkeyWindowProc)
	mapHotkeyState        struct {
		sync.Mutex
		threadID uint32
		events   chan rawMapKeyEvent
		pressedM bool
	}
)

// startMapHotkey receives a background copy through Raw Input. It deliberately
// does not use RIDEV_NOLEGACY, so Windows keeps delivering ordinary key input.
func startMapHotkey(callback func(uint32, string)) (func(), error) {
	ready := make(chan error, 1)
	done := make(chan struct{})
	var stopOnce sync.Once
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		instance, _, callErr := getModuleHandle.Call(0)
		if instance == 0 {
			ready <- fmt.Errorf("GetModuleHandleW: %w", callErr)
			return
		}
		name, _ := windows.UTF16PtrFromString("TarkovSquadCompanion.RawInput")
		class := wndClassEx{Size: uint32(unsafe.Sizeof(wndClassEx{})), WndProc: mapHotkeyWndProc, Instance: windows.Handle(instance), ClassName: name}
		atom, _, callErr := registerClassEx.Call(uintptr(unsafe.Pointer(&class)))
		if atom == 0 && callErr != syscall.Errno(1410) {
			ready <- fmt.Errorf("RegisterClassExW: %w", callErr)
			return
		}
		hwnd, _, callErr := createWindowEx.Call(0, uintptr(unsafe.Pointer(name)), 0, 0, 0, 0, 0, 0, ^uintptr(2), 0, instance, 0)
		if hwnd == 0 {
			ready <- fmt.Errorf("CreateWindowExW: %w", callErr)
			return
		}
		rid := rawInputDevice{UsagePage: 1, Usage: 6, Flags: ridevInputSink, Target: windows.Handle(hwnd)}
		ok, _, callErr := registerRawInput.Call(uintptr(unsafe.Pointer(&rid)), 1, unsafe.Sizeof(rid))
		if ok == 0 {
			_, _, _ = destroyWindow.Call(hwnd)
			ready <- fmt.Errorf("RegisterRawInputDevices: %w", callErr)
			return
		}
		thread, _, _ := getCurrentThreadID.Call()
		events := make(chan rawMapKeyEvent, 8)
		dispatchDone := make(chan struct{})
		go func() {
			defer close(dispatchDone)
			for event := range events {
				callback(event.pid, event.image)
			}
		}()
		mapHotkeyState.Lock()
		mapHotkeyState.threadID = uint32(thread)
		mapHotkeyState.events = events
		mapHotkeyState.Unlock()
		var queued msg
		_, _, _ = peekMessage.Call(uintptr(unsafe.Pointer(&queued)), 0, 0, 0, 0) // create the queue before Stop can post WM_QUIT
		ready <- nil
		defer close(done)
		var m msg
		for {
			result, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
			if int32(result) <= 0 {
				break
			}
			_, _, _ = translateMessage.Call(uintptr(unsafe.Pointer(&m)))
			_, _, _ = dispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
		}
		_, _, _ = destroyWindow.Call(hwnd)
		mapHotkeyState.Lock()
		mapHotkeyState.threadID, mapHotkeyState.events, mapHotkeyState.pressedM = 0, nil, false
		mapHotkeyState.Unlock()
		close(events)
		<-dispatchDone
	}()
	if err := <-ready; err != nil {
		return func() {}, err
	}
	stop := func() {
		stopOnce.Do(func() {
			mapHotkeyState.Lock()
			id := mapHotkeyState.threadID
			mapHotkeyState.Unlock()
			if id != 0 {
				ok, _, _ := postThreadMessage.Call(uintptr(id), wmQuit, 0, 0)
				if ok == 0 {
					return
				}
				<-done
			}
		})
	}
	return stop, nil
}

func mapHotkeyWindowProc(hwnd windows.Handle, message uint32, wParam, lParam uintptr) uintptr {
	if message == wmInput {
		if wParam == trimInput || wParam == trimInputSink {
			var data rawInput
			size := uint32(unsafe.Sizeof(data))
			read, _, _ := getRawInputData.Call(lParam, ridInput, uintptr(unsafe.Pointer(&data)), uintptr(unsafe.Pointer(&size)), unsafe.Sizeof(rawInputHeader{}))
			if read != ^uintptr(0) && data.Header.Type == trimKeyboard && data.Keyboard.VKey == vkM {
				keyUp := data.Keyboard.Flags&trimKeyboardBreak != 0
				mapHotkeyState.Lock()
				var fire bool
				mapHotkeyState.pressedM, fire = mapMKeyTransition(mapHotkeyState.pressedM, keyUp)
				events := mapHotkeyState.events
				mapHotkeyState.Unlock()
				if fire && events != nil {
					pid, image := foregroundProcess()
					events <- rawMapKeyEvent{pid: pid, image: image}
				}
			}
			if wParam == trimInput {
				_, _, _ = defWindowProc.Call(uintptr(hwnd), uintptr(message), wParam, lParam)
			}
		}
		return 0
	}
	r, _, _ := defWindowProc.Call(uintptr(hwnd), uintptr(message), wParam, lParam)
	return r
}

func mapMKeyTransition(wasDown, keyUp bool) (isDown, fire bool) {
	if keyUp {
		return false, false
	}
	return true, !wasDown
}

func foregroundProcess() (uint32, string) {
	hwnd, _, _ := getForegroundWindow.Call()
	var pid uint32
	if hwnd == 0 {
		return 0, ""
	}
	_, _, _ = getWindowProcessID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	h, _, _ := openProcess.Call(processQueryLimitedInformation, 0, uintptr(pid))
	if h == 0 {
		return pid, ""
	}
	defer closeHandle.Call(h)
	buffer := make([]uint16, 32768)
	length := uint32(len(buffer))
	ok, _, _ := queryFullProcessImage.Call(h, 0, uintptr(unsafe.Pointer(&buffer[0])), uintptr(unsafe.Pointer(&length)))
	if ok == 0 || length == 0 {
		return pid, ""
	}
	return pid, strings.ToLower(windows.UTF16ToString(buffer[:length]))
}

func findMapWindow(pid uint32) (windows.Handle, error) {
	className, err := windows.UTF16PtrFromString(mapWindowClass)
	if err != nil {
		return 0, err
	}
	var after uintptr
	for {
		hwnd, _, _ := findWindowEx.Call(0, after, uintptr(unsafe.Pointer(className)), 0)
		if hwnd == 0 {
			return 0, fmt.Errorf("map window for process %d was not found", pid)
		}
		after = hwnd
		var owner uint32
		thread, _, _ := getWindowProcessID.Call(hwnd, uintptr(unsafe.Pointer(&owner)))
		if thread != 0 && owner == pid {
			return windows.Handle(hwnd), nil
		}
	}
}

func showMapWindow(pid uint32) error {
	deadline := time.Now().Add(time.Second)
	var hwnd windows.Handle
	var err error
	for {
		hwnd, err = findMapWindow(pid)
		if err == nil || time.Now().After(deadline) {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if err != nil {
		return err
	}
	_, _, _ = showWindow.Call(uintptr(hwnd), 9) // SW_RESTORE
	ok, _, callErr := setForegroundWindow.Call(uintptr(hwnd))
	if ok == 0 {
		return fmt.Errorf("SetForegroundWindow: %w", callErr)
	}
	return nil
}

func closeMapWindow(pid uint32) error {
	hwnd, err := findMapWindow(pid)
	if err != nil {
		return err
	}
	ok, _, callErr := postMessage.Call(uintptr(hwnd), 0x0010, 0, 0) // WM_CLOSE
	if ok == 0 {
		return fmt.Errorf("PostMessage(WM_CLOSE): %w", callErr)
	}
	return nil
}
