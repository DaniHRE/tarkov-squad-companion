export namespace config {

	export class UpdateSettings {
	    enableAutoCheck: boolean;
	    checkIntervalHours: number;
	    updateChannel: string;

	    static createFrom(source: any = {}) {
	        return new UpdateSettings(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enableAutoCheck = source["enableAutoCheck"];
	        this.checkIntervalHours = source["checkIntervalHours"];
	        this.updateChannel = source["updateChannel"];
	    }
	}
	export class ReconnectOptions {
	    reconnectIntervalMs: number;
	    maxReconnectAttempts: number;

	    static createFrom(source: any = {}) {
	        return new ReconnectOptions(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.reconnectIntervalMs = source["reconnectIntervalMs"];
	        this.maxReconnectAttempts = source["maxReconnectAttempts"];
	    }
	}
	export class MonitorOptions {
	    debounceTimeMs: number;
	    ignoreInitial: boolean;

	    static createFrom(source: any = {}) {
	        return new MonitorOptions(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.debounceTimeMs = source["debounceTimeMs"];
	        this.ignoreInitial = source["ignoreInitial"];
	    }
	}
	export class Config {
	    remoteId: string;
	    manualMapOverride: string;
	    screenshotDir: string;
	    logsDir: string;
	    autoConnect: boolean;
	    autoProcessExisting: boolean;
	    positionUpdateThrottleMs: number;
	    debugLogging: boolean;
	    darkMode: boolean;
	    showMapPreferencesButton: boolean;
	    enableQuestTracking: boolean;
	    tarkovTrackerUrl: string;
	    tarkovTrackerToken: string;
	    tarkovTrackerGameMode: string;
	    monitorOptions: MonitorOptions;
	    reconnectOptions: ReconnectOptions;
	    updateSettings: UpdateSettings;
	    dismissedNotices: string[];
	    setupComplete: boolean;

	    static createFrom(source: any = {}) {
	        return new Config(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.remoteId = source["remoteId"];
	        this.manualMapOverride = source["manualMapOverride"];
	        this.screenshotDir = source["screenshotDir"];
	        this.logsDir = source["logsDir"];
	        this.autoConnect = source["autoConnect"];
	        this.autoProcessExisting = source["autoProcessExisting"];
	        this.positionUpdateThrottleMs = source["positionUpdateThrottleMs"];
	        this.debugLogging = source["debugLogging"];
	        this.darkMode = source["darkMode"];
	        this.showMapPreferencesButton = source["showMapPreferencesButton"];
	        this.enableQuestTracking = source["enableQuestTracking"];
	        this.tarkovTrackerUrl = source["tarkovTrackerUrl"];
	        this.tarkovTrackerToken = source["tarkovTrackerToken"];
	        this.tarkovTrackerGameMode = source["tarkovTrackerGameMode"];
	        this.monitorOptions = this.convertValues(source["monitorOptions"], MonitorOptions);
	        this.reconnectOptions = this.convertValues(source["reconnectOptions"], ReconnectOptions);
	        this.updateSettings = this.convertValues(source["updateSettings"], UpdateSettings);
	        this.dismissedNotices = source["dismissedNotices"];
	        this.setupComplete = source["setupComplete"];
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}



}

export namespace main {

	export class IntegrationConfigStatus {
	    screenshotDir: string;
	    remoteIdPresent: boolean;
	    questTrackingEnabled: boolean;
	    questTrackingConfigured: boolean;

	    static createFrom(source: any = {}) {
	        return new IntegrationConfigStatus(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.screenshotDir = source["screenshotDir"];
	        this.remoteIdPresent = source["remoteIdPresent"];
	        this.questTrackingEnabled = source["questTrackingEnabled"];
	        this.questTrackingConfigured = source["questTrackingConfigured"];
	    }
	}
	export class QuestTrackingStatus {
	    enabled: boolean;
	    configured: boolean;

	    static createFrom(source: any = {}) {
	        return new QuestTrackingStatus(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.configured = source["configured"];
	    }
	}
	export class WebsocketStatus {
	    totalReconnects: number;
	    lastPingTime: string;
	    lastPingAgo?: string;
	    connectionStartTime?: string;
	    connectionUptime: string;

	    static createFrom(source: any = {}) {
	        return new WebsocketStatus(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.totalReconnects = source["totalReconnects"];
	        this.lastPingTime = source["lastPingTime"];
	        this.lastPingAgo = source["lastPingAgo"];
	        this.connectionStartTime = source["connectionStartTime"];
	        this.connectionUptime = source["connectionUptime"];
	    }
	}
	export class ScreenshotStatus {
	    isMonitoring: boolean;
	    directory?: string;
	    processedCount: number;
	    pendingCount: number;
	    watcherActive?: boolean;

	    static createFrom(source: any = {}) {
	        return new ScreenshotStatus(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.isMonitoring = source["isMonitoring"];
	        this.directory = source["directory"];
	        this.processedCount = source["processedCount"];
	        this.pendingCount = source["pendingCount"];
	        this.watcherActive = source["watcherActive"];
	    }
	}
	export class StatusMap {
	    id: string;
	    displayName: string;

	    static createFrom(source: any = {}) {
	        return new StatusMap(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.displayName = source["displayName"];
	    }
	}
	export class AppStatus {
	    isRunning: boolean;
	    isConfigured: boolean;
	    manualMapOverride: string;
	    hasScreenshotDir: boolean;
	    hasLogsDir: boolean;
	    initialized: boolean;
	    connected: boolean;
	    monitoring: boolean;
	    currentMap: string;
	    currentNormalizedMap: string;
	    availableMaps: StatusMap[];
	    lastPosition?: position.PositionData;
	    lastUpdate: string;
	    screenshot: ScreenshotStatus;
	    websocket: WebsocketStatus;
	    questTracking: QuestTrackingStatus;
	    config?: IntegrationConfigStatus;

	    static createFrom(source: any = {}) {
	        return new AppStatus(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.isRunning = source["isRunning"];
	        this.isConfigured = source["isConfigured"];
	        this.manualMapOverride = source["manualMapOverride"];
	        this.hasScreenshotDir = source["hasScreenshotDir"];
	        this.hasLogsDir = source["hasLogsDir"];
	        this.initialized = source["initialized"];
	        this.connected = source["connected"];
	        this.monitoring = source["monitoring"];
	        this.currentMap = source["currentMap"];
	        this.currentNormalizedMap = source["currentNormalizedMap"];
	        this.availableMaps = this.convertValues(source["availableMaps"], StatusMap);
	        this.lastPosition = this.convertValues(source["lastPosition"], position.PositionData);
	        this.lastUpdate = source["lastUpdate"];
	        this.screenshot = this.convertValues(source["screenshot"], ScreenshotStatus);
	        this.websocket = this.convertValues(source["websocket"], WebsocketStatus);
	        this.questTracking = this.convertValues(source["questTracking"], QuestTrackingStatus);
	        this.config = this.convertValues(source["config"], IntegrationConfigStatus);
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

	export class LogEntry {
	    timestamp: string;
	    level: string;
	    message: string;

	    static createFrom(source: any = {}) {
	        return new LogEntry(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.timestamp = source["timestamp"];
	        this.level = source["level"];
	        this.message = source["message"];
	    }
	}


	export class StartupDirectoryCheck {
	    path: string;
	    state: string;

	    static createFrom(source: any = {}) {
	        return new StartupDirectoryCheck(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.state = source["state"];
	    }
	}
	export class StartupPathChecks {
	    screenshots: StartupDirectoryCheck;
	    logs: StartupDirectoryCheck;

	    static createFrom(source: any = {}) {
	        return new StartupPathChecks(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.screenshots = this.convertValues(source["screenshots"], StartupDirectoryCheck);
	        this.logs = this.convertValues(source["logs"], StartupDirectoryCheck);
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}


}

export namespace notice {

	export class Notice {
	    id: string;
	    severity: string;
	    title: string;
	    body: string;
	    link?: string;
	    linkText?: string;
	    // Go type: time
	    expires?: any;

	    static createFrom(source: any = {}) {
	        return new Notice(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.severity = source["severity"];
	        this.title = source["title"];
	        this.body = source["body"];
	        this.link = source["link"];
	        this.linkText = source["linkText"];
	        this.expires = this.convertValues(source["expires"], null);
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace position {

	export class PositionData {
	    x: number;
	    y: number;
	    z: number;
	    rotation: number;
	    map: string;
	    source: string;
	    confidence: number;
	    filepath: string;
	    filename: string;
	    // Go type: time
	    timestamp: any;
	    processed: boolean;

	    static createFrom(source: any = {}) {
	        return new PositionData(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	        this.z = source["z"];
	        this.rotation = source["rotation"];
	        this.map = source["map"];
	        this.source = source["source"];
	        this.confidence = source["confidence"];
	        this.filepath = source["filepath"];
	        this.filename = source["filename"];
	        this.timestamp = this.convertValues(source["timestamp"], null);
	        this.processed = source["processed"];
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace updater {

	export class ReleaseNote {
	    tag: string;
	    name: string;
	    body: string;
	    // Go type: time
	    publishedAt?: any;
	    releaseUrl: string;
	    // Go type: time
	    fetchedAt: any;

	    static createFrom(source: any = {}) {
	        return new ReleaseNote(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tag = source["tag"];
	        this.name = source["name"];
	        this.body = source["body"];
	        this.publishedAt = this.convertValues(source["publishedAt"], null);
	        this.releaseUrl = source["releaseUrl"];
	        this.fetchedAt = this.convertValues(source["fetchedAt"], null);
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ReleaseNotesResult {
	    version: string;
	    tag: string;
	    lookup: string;
	    note?: ReleaseNote;
	    saved: boolean;
	    releaseUrl: string;
	    // Go type: time
	    retryAt?: any;

	    static createFrom(source: any = {}) {
	        return new ReleaseNotesResult(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.tag = source["tag"];
	        this.lookup = source["lookup"];
	        this.note = this.convertValues(source["note"], ReleaseNote);
	        this.saved = source["saved"];
	        this.releaseUrl = source["releaseUrl"];
	        this.retryAt = this.convertValues(source["retryAt"], null);
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class UpdateInfo {
	    version: string;
	    releaseUrl: string;
	    // Go type: time
	    releaseDate: any;
	    releaseName: string;
	    releaseBody: string;
	    assetUrl: string;
	    assetName: string;
	    assetSize: number;
	    isPrerelease: boolean;

	    static createFrom(source: any = {}) {
	        return new UpdateInfo(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.releaseUrl = source["releaseUrl"];
	        this.releaseDate = this.convertValues(source["releaseDate"], null);
	        this.releaseName = source["releaseName"];
	        this.releaseBody = source["releaseBody"];
	        this.assetUrl = source["assetUrl"];
	        this.assetName = source["assetName"];
	        this.assetSize = source["assetSize"];
	        this.isPrerelease = source["isPrerelease"];
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class VersionOption {
	    version: string;
	    // Go type: time
	    publishedAt: any;
	    isLatest: boolean;

	    static createFrom(source: any = {}) {
	        return new VersionOption(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.publishedAt = this.convertValues(source["publishedAt"], null);
	        this.isLatest = source["isLatest"];
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

