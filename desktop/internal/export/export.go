package export

import (
	"context"
	"os"
	"path/filepath"

	"github.com/egoist/mygo"
)

// FileExport saves user exports through the native save dialog.
type FileExport struct{}

func defaultDir() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return ""
	}
	for _, name := range []string{"Desktop", "Downloads"} {
		dir := filepath.Join(home, name)
		if st, err := os.Stat(dir); err == nil && st.IsDir() {
			return dir
		}
	}
	return home
}

// SaveText asks where to save content and writes it there. It returns the
// chosen path, or "" when the user cancels the dialog.
func (*FileExport) SaveText(ctx context.Context, content, defaultName, filterName string, extensions []string) (string, error) {
	var filters []mygo.FileFilter
	if len(extensions) > 0 {
		filters = append(filters, mygo.FileFilter{Name: filterName, Extensions: extensions})
	}
	defaultPath := defaultName
	if !filepath.IsAbs(defaultName) {
		if dir := defaultDir(); dir != "" {
			defaultPath = filepath.Join(dir, defaultName)
		}
	}
	path, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		DefaultPath: defaultPath,
		ButtonLabel: "保存",
		Message:     "选择导出文件的保存位置",
		Filters:     filters,
	})
	if err != nil || path == "" {
		return "", err
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		return "", err
	}
	return path, nil
}
