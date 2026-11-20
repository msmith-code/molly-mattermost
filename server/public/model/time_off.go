// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package model

import (
	"errors"
	"net/http"
	"time"
)

// RMFB-1 stubs: the signatures are final, the bodies are not implemented yet.

const (
	UserPropsKeyTimeOff = "timeOff"

	TimeOffNoteMaxCodePoints = 100
	TimeOffMaxDays           = 365
)

type TimeOff struct {
	StartDate    string `json:"start_date"`
	EndDate      string `json:"end_date"`
	BackupUserId string `json:"backup_user_id"`
	Note         string `json:"note"`
}

var errTimeOffNotImplemented = errors.New("time off is not implemented")

func newTimeOffNotImplementedError(where string) *AppError {
	return NewAppError(where, "api.user.time_off.not_implemented.app_error", nil, "", http.StatusNotImplemented)
}

func (t *TimeOff) PreSave() {}

func (t *TimeOff) IsValid(now time.Time) *AppError {
	return newTimeOffNotImplementedError("TimeOff.IsValid")
}

func (u *User) SetTimeOff(t *TimeOff) error {
	return errTimeOffNotImplemented
}

func (u *User) GetTimeOff() *TimeOff {
	return &TimeOff{StartDate: "not-implemented", EndDate: "not-implemented"}
}

func (u *User) ClearTimeOff() {}
