package main

import (
	"fmt"
	"github.com/DaniHRE/tarkov-squad-companion/internal/integration"
	"github.com/DaniHRE/tarkov-squad-companion/internal/position"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
	"log"
	"time"
)

// ===== EVENT HANDLING =====

// setupIntegrationEventHandlers sets up event handlers from integration to forward to frontend
func (a *App) setupIntegrationEventHandlers(in *integration.Integration) {
	if in == nil {
		return
	}

	// Forward integration events to Wails events
	in.OnEvent("connected", func(data interface{}) {
		a.logInfo("WebSocket connected")
		a.emitEvent("integration:connected", data)
	})

	in.OnEvent("disconnected", func(data interface{}) {
		a.logInfo("WebSocket disconnected")
		a.emitEvent("integration:disconnected", data)
	})

	in.OnEvent("mapDetected", func(data interface{}) {
		if mapName, ok := data.(string); ok {
			a.logInfo(fmt.Sprintf("Map view updated: %s", mapName))
			// Keep the map viewer window in sync
			if a.overlayServer != nil {
				a.overlayServer.SetCurrentMap(mapName)
			}
		}
		a.emitEvent("integration:mapDetected", data)
	})

	for _, eventName := range []string{"raidEnded", "raidExited"} {
		name := eventName
		in.OnEvent(name, func(data interface{}) {
			if a.overlayServer != nil {
				a.overlayServer.SetCurrentMap("")
			}
			a.emitEvent("integration:"+name, data)
		})
	}

	in.OnEvent("screenshotProcessed", func(data interface{}) {
		if mapData, ok := data.(map[string]interface{}); ok {
			if success, ok := mapData["success"].(bool); ok && success {
				if posData, ok := mapData["positionData"].(*position.PositionData); ok {
					a.logDebug(fmt.Sprintf("Screenshot processed: %.2f, %.2f, %.2f on %s",
						posData.X, posData.Y, posData.Z, posData.Map))
				}
			}
		}
		a.emitEvent("integration:screenshotProcessed", data)
	})
	in.OnEvent("questStatusChanged", func(data interface{}) {
		a.logInfo("Quest status changed")
		a.emitEvent("integration:questStatusChanged", data)
	})

	in.OnEvent("error", func(data interface{}) {
		if errMsg, ok := data.(string); ok {
			a.logError(errMsg)
		} else {
			a.logError(fmt.Sprintf("Integration error: %v", data))
		}
		a.emitEvent("integration:error", data)
	})

}

// emitEvent emits an event to the frontend
func (a *App) emitEvent(eventName string, data interface{}) {
	if a.ctx == nil {
		return
	}
	wailsRuntime.EventsEmit(a.ctx, eventName, data)
}

// ===== LOGGING HELPERS =====

func (a *App) logInfo(message string) {
	a.logger.Add("info", message)
	log.Println("[INFO]", message)
	a.emitEvent("log:added", LogEntry{
		Timestamp: time.Now().Format(time.RFC3339),
		Level:     "info",
		Message:   message,
	})
}

func (a *App) logWarning(message string) {
	a.logger.Add("warning", message)
	log.Println("[WARNING]", message)
	a.emitEvent("log:added", LogEntry{
		Timestamp: time.Now().Format(time.RFC3339),
		Level:     "warning",
		Message:   message,
	})
}

func (a *App) logError(message string) {
	a.logger.Add("error", message)
	log.Println("[ERROR]", message)
	a.emitEvent("log:added", LogEntry{
		Timestamp: time.Now().Format(time.RFC3339),
		Level:     "error",
		Message:   message,
	})
}

func (a *App) logDebug(message string) {
	// Only log debug messages if debug logging is enabled
	if a.config != nil && a.config.DebugLogging {
		a.logger.Add("debug", message)
		log.Println("[DEBUG]", message)
		a.emitEvent("log:added", LogEntry{
			Timestamp: time.Now().Format(time.RFC3339),
			Level:     "debug",
			Message:   message,
		})
	}
}

// ===== LOGGER INTERFACE IMPLEMENTATION =====
// These methods implement the logger.Logger interface so App can be passed to backend services

func (a *App) Debug(message string) {
	a.logDebug(message)
}

func (a *App) Info(message string) {
	a.logInfo(message)
}

func (a *App) Warning(message string) {
	a.logWarning(message)
}

func (a *App) Error(message string) {
	a.logError(message)
}
