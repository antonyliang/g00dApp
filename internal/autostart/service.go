package autostart

// Service handles the registration of the application to start automatically on login.
type Service struct{}

func NewService() *Service {
	return &Service{}
}

// launchCommand is the command line to register: the quoted executable, so a
// path with spaces stays one argument, followed by args as given.
func launchCommand(exePath, args string) string {
	quoted := `"` + exePath + `"`
	if args == "" {
		return quoted
	}
	return quoted + " " + args
}
