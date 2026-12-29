package constants

const (
	// Kovaaks player progress endpoint. Use fmt.Sprintf with benchmarkId and steamId.
	KovaaksPlayerProgressURL = "https://kovaaks.com/webapp-backend/benchmarks/player-progress-rank-benchmark?benchmarkId=%d&steamId=%s"

	// evxl.app, whose bundle carries the master benchmark catalog.
	EvxlSiteURL = "https://evxl.app/"
	// evxl.app's API, which serves the benchmarks its users publish.
	EvxlAPIURL = "https://api.evxl.app/"
)
