package constants

const (
	// Settings + paths
	// Name of the app config folder in the user's home directory
	ConfigDirName = "." + AppName

	// Default Kovaak's stats directory on Windows
	DefaultWindowsKovaaksStatsDir = `C:\\Program Files (x86)\\Steam\\steamapps\\common\\FPSAimTrainer\\FPSAimTrainer\\stats`

	// Environment variable that overrides the default stats directory (useful in dev containers)
	EnvStatsDirVar = "G00DAPP_STATS_DIR"

	// Cache file names
	BenchmarksCacheFileName = "benchmarks.json"
	SettingsFileName        = "settings.json"

	// Benchmark catalog synced from evxl.app, kept in the config dir rather than
	// the cache dir so that clearing the cache does not revert it.
	SyncedCatalogFileName = "benchmarks_evxl.json"
)
