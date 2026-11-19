// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package model

import "time"

const (
	UserPropsKeyTimeOff = "timeOff"

	TimeOffNoteMaxRunes = 100
	TimeOffMaxDays      = 365
	TimeOffDateLayout   = "2006-01-02"
)

type TimeOff struct {
	StartDate    string `json:"start_date"`
	EndDate      string `json:"end_date"`
	BackupUserId string `json:"backup_user_id"`
	Note         string `json:"note"`
}

func (to *TimeOff) PreSave() {}

func (to *TimeOff) IsValid(now time.Time) *AppError {
	return nil
}

func (u *User) SetTimeOff(to *TimeOff) error {
	return nil
}

func (u *User) GetTimeOff() *TimeOff {
	return nil
}

func (u *User) ClearTimeOff() {}

func (u *User) ValidateTimeOff() bool {
	return true
}
