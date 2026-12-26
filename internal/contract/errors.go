package contract

// Kind says what went wrong, in the same words for every backend.
type Kind string

const (
	// Conflict: the write was based on a state that is no longer the stored one.
	Conflict Kind = "conflict"
	// Elsewhere: the change was made in another rack than the one it was about to be written to.
	Elsewhere Kind = "elsewhere"
	// Invalid: the rules refuse it, for the reasons given.
	Invalid Kind = "invalid"
	Missing Kind = "missing"
	// Locked: the modules of this rack are locked in place.
	Locked Kind = "locked"
	// Damaged: something stored cannot be read, and was left as it is.
	Damaged Kind = "damaged"
	// Storage: it could not be read or written.
	Storage Kind = "storage"
	// Unsupported: this backend cannot do it.
	Unsupported Kind = "unsupported"
	Malformed   Kind = "malformed"
	TooLarge    Kind = "too-large"
)

func (Kind) Values() []Kind {
	return []Kind{Conflict, Elsewhere, Invalid, Missing, Locked, Damaged, Storage, Unsupported, Malformed, TooLarge}
}

// Error is the answer of every operation that did not work.
type Error struct {
	Kind      Kind          `json:"kind"`
	Message   string        `json:"error"`
	Reasons   []string      `json:"reasons,omitempty"`
	Conflicts []CSVConflict `json:"conflicts,omitempty"`
	// Cause is what the backend knows about it. It is for its log and never leaves it.
	Cause error `json:"-"`
}

// CSVConflict is one module that a CSV file describes in two ways.
type CSVConflict struct {
	ModuleID string   `json:"moduleId"`
	Rows     []int    `json:"rows"`
	Fields   []string `json:"fields"`
}

func (e *Error) Error() string { return e.Message }
func (e *Error) Unwrap() error { return e.Cause }

// Refuse is an Error of a kind with a message for the user.
func Refuse(kind Kind, message string) *Error { return &Error{Kind: kind, Message: message} }

// Because is an Error that says what another error says.
func Because(kind Kind, err error) *Error {
	e := &Error{Kind: kind, Message: err.Error(), Cause: err}
	if kind == Invalid {
		e.Reasons = []string{e.Message}
	}
	return e
}
