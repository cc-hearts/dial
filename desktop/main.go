package main

import (
	"log"
	"runtime"
	"time"

	"github.com/egoist/mygo"

	"dial/desktop/internal/export"
	"dial/desktop/internal/vault"
)

// TotpTick notifies the WebView frontend every second to refresh 30s TOTP countdowns.
var TotpTick = mygo.NewEvent[int64]("totpTick")

func main() {
	vaultSvc := vault.NewService()
	mygo.Bind(vaultSvc)
	mygo.Bind(&export.FileExport{})

	mygo.App.WhenReady(func() {
		opts := mygo.WindowOptions{
			Title:             "Dial",
			Width:             1140,
			Height:            740,
			MinWidth:          860,
			MinHeight:         580,
			TitleBarStyle:     mygo.TitleBarHiddenInset,
			TitleBarHeight:    42,
			HideWindowButtons: runtime.GOOS != "darwin",
			BackgroundColor:   "light-dark(#eff1f7, #13151c)",
			StateKey:          "dial-main",
			URL:               "/",
		}
		// macOS keeps native traffic lights and vibrancy; Windows and Linux draw
		// their own controls in the page and use a normal window bitmap, avoiding
		// the DirectComposition-only caption path of Transparent/noRedirect windows.
		if runtime.GOOS == "darwin" {
			opts.TrafficLightPosition = &mygo.Point{X: 16, Y: 16}
			opts.Transparent = true
			opts.Vibrancy = mygo.VibrancySidebar
		}
		win := mygo.NewWindow(opts)

		go func() {
			ticker := time.NewTicker(time.Second)
			defer ticker.Stop()
			for t := range ticker.C {
				if TotpTick.Emit(win, t.Unix()) != nil {
					return
				}
			}
		}()
	})

	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
