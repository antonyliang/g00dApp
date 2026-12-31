package main

import (
	"context"
	"embed"
	"flag"
	"log"
	"strings"

	"g00dApp/internal/constants"
	"g00dApp/internal/updater"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/logger"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

// A custom command or another installation must retain its own login entry.
func isLegacyLoginCommand(command, exe string) bool {
	return strings.EqualFold(command, `"`+exe+`" --monitor`)
}

func main() {
	monitor := flag.Bool("monitor", false, "Retired login entry, clean up and exit")
	afterUpdate := flag.Bool("after-update", false, "Wait for the previous app instance to exit")
	flag.Parse()
	// Earlier app versions registered this executable at Windows login. Never open
	// a window from a leftover --monitor command, even if cleanup fails.
	if err := removeLegacyLoginEntry(); err != nil {
		log.Printf("Could not remove legacy login entry: %v", err)
	}
	if *monitor {
		return
	}
	if *afterUpdate {
		updater.WaitForParent()
	}

	// Create an instance of the app structure
	app := NewApp()

	// Create application with options
	err := wails.Run(&options.App{
		Title:  constants.AppName,
		Width:  1500,
		Height: 900,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 0, G: 0, B: 0, A: 1},
		OnStartup:        app.startup,
		LogLevel:         logger.ERROR,
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: constants.ApplicationID,
			OnSecondInstanceLaunch: func(secondInstanceData options.SecondInstanceData) {
				app.showWindow()
			},
		},
		OnBeforeClose: func(ctx context.Context) (prevent bool) {
			return app.installing.Load() && !app.isQuitting.Load()
		},
		Windows: &windows.Options{
			Theme:                windows.Dark,
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
			DisableWindowIcon:    false,
		},
		Bind: []interface{}{
			app,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
