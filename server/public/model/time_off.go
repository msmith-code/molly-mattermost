// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package model

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	UserPropsKeyTimeOff = "timeOff"

	TimeOffNoteMaxCodePoints = 100
	TimeOffMaxDays           = 365

	timeOffDateLayout = "2006-01-02"
)

var timeOffDateRegexp = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// TimeOff is one time-off window, stored as JSON under User.Props[UserPropsKeyTimeOff].
// Dates are inclusive calendar dates (YYYY-MM-DD) with no timezone.
type TimeOff struct {
	StartDate    string `json:"start_date"`
	EndDate      string `json:"end_date"`
	BackupUserId string `json:"backup_user_id"`
	Note         string `json:"note"`
}

// trimTimeOffNote removes the same characters as JavaScript's String.prototype.trim(),
// which unlike strings.TrimSpace includes U+FEFF.
func trimTimeOffNote(s string) string {
	return strings.TrimFunc(s, func(r rune) bool { return unicode.IsSpace(r) || r == '\uFEFF' })
}

func parseTimeOffDate(s string) (time.Time, bool) {
	if !timeOffDateRegexp.MatchString(s) {
		return time.Time{}, false
	}
	d, err := time.Parse(timeOffDateLayout, s)
	if err != nil {
		return time.Time{}, false
	}
	if d.Format(timeOffDateLayout) != s {
		return time.Time{}, false
	}
	return d, true
}

func (t *TimeOff) PreSave() {
	t.Note = trimTimeOffNote(t.Note)
	t.BackupUserId = strings.TrimSpace(t.BackupUserId)
}

// IsValid checks the rules that need no store access, in a fixed order so a window with
// several problems always reports the same error. now is used for the "already over" rule,
// which allows yesterday in UTC so the window is still current for someone in UTC-12.
func (t *TimeOff) IsValid(now time.Time) *AppError {
	start, ok := parseTimeOffDate(t.StartDate)
	if !ok {
		return NewAppError("TimeOff.IsValid", "api.user.time_off.invalid_start_date.app_error", nil, "", http.StatusBadRequest)
	}
	end, ok := parseTimeOffDate(t.EndDate)
	if !ok {
		return NewAppError("TimeOff.IsValid", "api.user.time_off.invalid_end_date.app_error", nil, "", http.StatusBadRequest)
	}
	if end.Before(start) {
		return NewAppError("TimeOff.IsValid", "api.user.time_off.end_before_start.app_error", nil, "", http.StatusBadRequest)
	}
	if int(end.Sub(start).Hours()/24)+1 > TimeOffMaxDays {
		return NewAppError("TimeOff.IsValid", "api.user.time_off.too_long.app_error", nil, "", http.StatusBadRequest)
	}
	nowUTC := now.UTC()
	yesterday := time.Date(nowUTC.Year(), nowUTC.Month(), nowUTC.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -1)
	if end.Before(yesterday) {
		return NewAppError("TimeOff.IsValid", "api.user.time_off.in_past.app_error", nil, "", http.StatusBadRequest)
	}
	if utf8.RuneCountInString(trimTimeOffNote(t.Note)) > TimeOffNoteMaxCodePoints {
		return NewAppError("TimeOff.IsValid", "api.user.time_off.note_too_long.app_error", nil, "", http.StatusBadRequest)
	}
	return nil
}

func (u *User) SetTimeOff(t *TimeOff) error {
	b, err := json.Marshal(t)
	if err != nil {
		return err
	}
	u.MakeNonNil()
	u.Props[UserPropsKeyTimeOff] = string(b)
	return nil
}

// GetTimeOff returns the stored window, or nil when there is none, it is malformed, or the
// user is a bot. Plugins and direct database writes can store anything, so it never fails.
func (u *User) GetTimeOff() *TimeOff {
	if u.IsBot || u.Props == nil {
		return nil
	}
	raw := u.Props[UserPropsKeyTimeOff]
	if raw == "" {
		return nil
	}
	var t TimeOff
	if err := json.Unmarshal([]byte(raw), &t); err != nil {
		return nil
	}
	if _, ok := parseTimeOffDate(t.StartDate); !ok {
		return nil
	}
	if _, ok := parseTimeOffDate(t.EndDate); !ok {
		return nil
	}
	return &t
}

func (u *User) ClearTimeOff() {
	delete(u.Props, UserPropsKeyTimeOff)
}

// IsActiveOn reports whether date (YYYY-MM-DD) falls within the window, inclusive on both ends.
// It is false when any of the three dates doesn't parse.
func (t *TimeOff) IsActiveOn(date string) bool {
	day, ok := parseTimeOffDate(date)
	if !ok {
		return false
	}
	start, ok := parseTimeOffDate(t.StartDate)
	if !ok {
		return false
	}
	end, ok := parseTimeOffDate(t.EndDate)
	if !ok {
		return false
	}
	return !day.Before(start) && !day.After(end)
}

// TimeOffLocation returns the location of a user's timezone setting, or UTC when it is unset or
// unknown. Unlike time.LoadLocation, "Local" also gives UTC rather than the server's own zone.
func TimeOffLocation(timezone StringMap) *time.Location {
	name := GetPreferredTimezone(timezone)
	if name == "" || name == "Local" {
		return time.UTC
	}
	loc, err := time.LoadLocation(name)
	if err != nil {
		return time.UTC
	}
	return loc
}

// FormatTimeOffDate formats a YYYY-MM-DD date as "Mon, Dec 28", adding the year when it differs
// from today's. It returns date unchanged when it doesn't parse.
func FormatTimeOffDate(date, today string) string {
	d, ok := parseTimeOffDate(date)
	if !ok {
		return date
	}
	if strings.HasPrefix(today, date[:4]) {
		return d.Format("Mon, Jan 2")
	}
	return d.Format("Mon, Jan 2, 2006")
}
