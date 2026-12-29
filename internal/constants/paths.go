package constants

const (
	// Settings + paths
	// Name of the app config folder in the user's home directory
	ConfigDirName = "." + AppName

	// Default Kovaak's stats directory on Windows
	DefaultWindowsKovaaksStatsDir = `C:\\Program Files (x86)\\Steam\\steamapps\\common\\FPSAimTrainer\\FPSAimTrainer\\stats`

	// Default Steam install directory (used to locate config/loginusers.vdf)
	DefaultWindowsSteamInstallDir = `C:\\Program Files (x86)\\Steam`

	// Environment variable names
	// If set, this overrides SteamID detection from loginusers.vdf
	EnvSteamIDVar = "G00DAPP_STEAM_ID"
	// If set, this overrides the default stats directory (useful in dev containers)
	EnvStatsDirVar = "G00DAPP_STATS_DIR"

	// Cache file names
	BenchmarksCacheFileName = "benchmarks.json"
	SettingsFileName        = "settings.json"

	// Benchmark catalog synced from evxl.app, kept in the config dir rather than
	// the cache dir so that clearing the cache does not revert it.
	SyncedCatalogFileName = "benchmarks_evxl.json"
)
