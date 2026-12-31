package main

import (
	"context"
	"embed"
	"flag"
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

func main() {
	monitor := flag.Bool("monitor", false, "Start in monitor mode (hidden)")
	afterUpdate := flag.Bool("after-update", false, "Wait for the previous app instance to exit")
	flag.Parse()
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
		StartHidden:      *monitor,
		LogLevel:         logger.ERROR,
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: constants.ApplicationID,
			OnSecondInstanceLaunch: func(secondInstanceData options.SecondInstanceData) {
				app.ShowWindow()
			},
		},
		OnBeforeClose: func(ctx context.Context) (prevent bool) {
			if app.installing.Load() && !app.isQuitting.Load() {
				return true
			}
			if app.shouldRunInBackground() {
				app.hideWindow()
				return true
			}
			return false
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
