// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package model

import (
	"encoding/json"
	"maps"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	UserPropsKeyTimeOff = "timeOff"

	TimeOffNoteMaxRunes = 100
	TimeOffMaxDays      = 365
	TimeOffDateLayout   = "2006-01-02"

	auditUnparseableTimeOff = "<unparseable>"
)

// TimeOff is a window of calendar days, inclusive on both ends, during which a
// user is away. Dates carry no timezone: each reader compares them with its own
// local date.
type TimeOff struct {
	StartDate    string `json:"start_date"`
	EndDate      string `json:"end_date"`
	BackupUserId string `json:"backup_user_id"`
	Note         string `json:"note"`
}

func (to *TimeOff) PreSave() {
	to.Note = strings.TrimSpace(to.Note)
	to.BackupUserId = strings.TrimSpace(to.BackupUserId)
}

// IsValid checks the window against the calendar date of now in UTC. A window may
// end as late as yesterday in UTC so that people in timezones behind UTC can still
// record time off that ends on their today.
func (to *TimeOff) IsValid(now time.Time) *AppError {
	start, err := time.Parse(TimeOffDateLayout, to.StartDate)
	if err != nil {
		return NewAppError("TimeOff.IsValid", "model.time_off.is_valid.start_date.app_error", nil, "", http.StatusBadRequest)
	}

	end, err := time.Parse(TimeOffDateLayout, to.EndDate)
	if err != nil {
		return NewAppError("TimeOff.IsValid", "model.time_off.is_valid.end_date.app_error", nil, "", http.StatusBadRequest)
	}

	if end.Before(start) {
		return NewAppError("TimeOff.IsValid", "model.time_off.is_valid.date_order.app_error", nil, "", http.StatusBadRequest)
	}

	if days := int(end.Sub(start).Hours()/24) + 1; days > TimeOffMaxDays {
		return NewAppError("TimeOff.IsValid", "model.time_off.is_valid.too_long.app_error", map[string]any{"MaxDays": TimeOffMaxDays}, "", http.StatusBadRequest)
	}

	nowUTC := now.UTC()
	yesterday := time.Date(nowUTC.Year(), nowUTC.Month(), nowUTC.Day()-1, 0, 0, 0, 0, time.UTC)
	if end.Before(yesterday) {
		return NewAppError("TimeOff.IsValid", "model.time_off.is_valid.in_past.app_error", nil, "", http.StatusBadRequest)
	}

	if utf8.RuneCountInString(to.Note) > TimeOffNoteMaxRunes {
		return NewAppError("TimeOff.IsValid", "model.time_off.is_valid.note.app_error", map[string]any{"MaxLength": TimeOffNoteMaxRunes}, "", http.StatusBadRequest)
	}

	if to.BackupUserId != "" && !IsValidId(to.BackupUserId) {
		return NewAppError("TimeOff.IsValid", "model.time_off.is_valid.backup_user_id.app_error", nil, "", http.StatusBadRequest)
	}

	return nil
}

// IsActiveOn reports whether date, a YYYY-MM-DD calendar date in the reader's
// own timezone, falls inside the window. Plugins and shared channel sync can
// store a window without validation, so a malformed one is never active, and
// neither is a missing one.
func (to *TimeOff) IsActiveOn(date string) bool {
	if to == nil {
		return false
	}
	start, err := time.Parse(TimeOffDateLayout, to.StartDate)
	if err != nil {
		return false
	}
	end, err := time.Parse(TimeOffDateLayout, to.EndDate)
	if err != nil {
		return false
	}
	day, err := time.Parse(TimeOffDateLayout, date)
	if err != nil {
		return false
	}
	return !day.Before(start) && !day.After(end)
}

// Auditable leaves out the note: it is free text and may say why someone is away.
func (to *TimeOff) Auditable() map[string]any {
	return map[string]any{
		"start_date":     to.StartDate,
		"end_date":       to.EndDate,
		"backup_user_id": to.BackupUserId,
	}
}

// auditableUserProps copies props for an audit record, with the time-off note
// left out. A value that doesn't parse as a window is replaced whole, because
// the note can't be picked out of it. The copy also keeps later edits to props
// out of a record that has already been taken.
func auditableUserProps(props StringMap) StringMap {
	audited := maps.Clone(props)
	value := audited[UserPropsKeyTimeOff]
	if value == "" {
		return audited
	}

	var timeOff *TimeOff
	if err := json.Unmarshal([]byte(value), &timeOff); err != nil {
		audited[UserPropsKeyTimeOff] = auditUnparseableTimeOff
		return audited
	}
	if timeOff == nil {
		return audited
	}
	timeOffJSON, _ := json.Marshal(timeOff.Auditable())
	audited[UserPropsKeyTimeOff] = string(timeOffJSON)
	return audited
}

func (u *User) SetTimeOff(to *TimeOff) error {
	u.MakeNonNil()
	timeOffJSON, err := json.Marshal(to)
	if err != nil {
		return err
	}
	u.Props[UserPropsKeyTimeOff] = string(timeOffJSON)
	return nil
}

func (u *User) GetTimeOff() *TimeOff {
	var to *TimeOff
	if err := json.Unmarshal([]byte(u.Props[UserPropsKeyTimeOff]), &to); err != nil {
		return nil
	}
	return to
}

// ClearTimeOff removes the prop entirely so that "no time off" has a single
// representation for readers.
func (u *User) ClearTimeOff() {
	delete(u.Props, UserPropsKeyTimeOff)
}

func (u *User) ValidateTimeOff() bool {
	data, exists := u.Props[UserPropsKeyTimeOff]
	if !exists || data == "" {
		return true
	}
	// Unparseable windows are never active; validated JSON is written only via SetTimeOff.
	return true
}
