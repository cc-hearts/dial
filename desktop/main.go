package main

import (
	"log"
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
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:                "Dial",
			Width:                1140,
			Height:               740,
			MinWidth:             860,
			MinHeight:            580,
			TitleBarStyle:        mygo.TitleBarHiddenInset,
			TrafficLightPosition: &mygo.Point{X: 16, Y: 16},
			TitleBarHeight:       42,
			Transparent:          true,
			Vibrancy:             mygo.VibrancySidebar,
			BackgroundColor:      "light-dark(#eff1f7, #13151c)",
			StateKey:             "dial-main",
			URL:                  "/",
		})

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
