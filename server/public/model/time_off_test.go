// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package model

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Fixed clock for validation: "yesterday in UTC" is 2026-11-19.
var timeOffTestNow = time.Date(2026, time.November, 20, 12, 0, 0, 0, time.UTC)

func TestTimeOffIsValid(t *testing.T) {
	valid := []struct {
		name string
		to   TimeOff
		now  time.Time
	}{
		{name: "basic window", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28"}},
		{name: "single day today", to: TimeOff{StartDate: "2026-11-20", EndDate: "2026-11-20"}},
		{name: "start in the past, end in the future", to: TimeOff{StartDate: "2026-11-01", EndDate: "2026-11-25"}},
		{name: "end is yesterday in UTC", to: TimeOff{StartDate: "2026-11-10", EndDate: "2026-11-19"}},
		{
			name: "end is today for someone in UTC-12 while it is already tomorrow in UTC",
			to:   TimeOff{StartDate: "2026-11-20", EndDate: "2026-11-20"},
			now:  time.Date(2026, time.November, 21, 3, 0, 0, 0, time.UTC),
		},
		{name: "exactly 365 days inclusive", to: TimeOff{StartDate: "2026-12-01", EndDate: "2027-11-30"}},
		{name: "leap day", to: TimeOff{StartDate: "2028-02-29", EndDate: "2028-03-01"}},
		{name: "backup and note are optional", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", BackupUserId: "", Note: ""}},
		{name: "note of 100 ASCII characters", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", Note: strings.Repeat("a", 100)}},
		{name: "note of 100 astral emoji counts code points, not UTF-16 units", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", Note: strings.Repeat("😀", 100)}},
		{name: "note of 50 letters with combining accents is 100 code points", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", Note: strings.Repeat("e\u0301", 50)}},
		{name: "surrounding whitespace and BOM are trimmed before counting", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", Note: " \t\uFEFF" + strings.Repeat("a", 100) + "\n "}},
		{name: "backup id format is not checked by the model", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", BackupUserId: "not-an-id"}},
	}
	for _, tc := range valid {
		t.Run("valid/"+tc.name, func(t *testing.T) {
			now := tc.now
			if now.IsZero() {
				now = timeOffTestNow
			}
			to := tc.to
			assert.Nil(t, to.IsValid(now))
		})
	}

	invalid := []struct {
		name string
		to   TimeOff
		id   string
	}{
		{name: "missing start", to: TimeOff{EndDate: "2026-12-28"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "start without zero padding", to: TimeOff{StartDate: "2026-2-3", EndDate: "2026-12-28"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "start not a real date", to: TimeOff{StartDate: "2026-02-30", EndDate: "2026-12-28"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "start month 13", to: TimeOff{StartDate: "2026-13-01", EndDate: "2026-12-28"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "start is a datetime", to: TimeOff{StartDate: "2026-12-21T00:00:00Z", EndDate: "2026-12-28"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "start with surrounding spaces", to: TimeOff{StartDate: " 2026-12-21", EndDate: "2026-12-28"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "start in another format", to: TimeOff{StartDate: "21/12/2026", EndDate: "2026-12-28"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "missing end", to: TimeOff{StartDate: "2026-12-21"}, id: "api.user.time_off.invalid_end_date.app_error"},
		{name: "end not a real date", to: TimeOff{StartDate: "2026-12-21", EndDate: "2027-02-29"}, id: "api.user.time_off.invalid_end_date.app_error"},
		{name: "both dates invalid reports start first", to: TimeOff{StartDate: "x", EndDate: "y"}, id: "api.user.time_off.invalid_start_date.app_error"},
		{name: "end before start", to: TimeOff{StartDate: "2026-12-28", EndDate: "2026-12-21"}, id: "api.user.time_off.end_before_start.app_error"},
		{name: "366 days inclusive", to: TimeOff{StartDate: "2026-12-01", EndDate: "2027-12-01"}, id: "api.user.time_off.too_long.app_error"},
		{name: "end before yesterday in UTC", to: TimeOff{StartDate: "2026-11-10", EndDate: "2026-11-18"}, id: "api.user.time_off.in_past.app_error"},
		{name: "note of 101 ASCII characters", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", Note: strings.Repeat("a", 101)}, id: "api.user.time_off.note_too_long.app_error"},
		{name: "note of 101 astral emoji", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", Note: strings.Repeat("😀", 101)}, id: "api.user.time_off.note_too_long.app_error"},
		{name: "note of 101 code points with combining accents", to: TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", Note: strings.Repeat("e\u0301", 50) + "x"}, id: "api.user.time_off.note_too_long.app_error"},
		{name: "end before start is reported before a long note", to: TimeOff{StartDate: "2026-12-28", EndDate: "2026-12-21", Note: strings.Repeat("a", 101)}, id: "api.user.time_off.end_before_start.app_error"},
	}
	for _, tc := range invalid {
		t.Run("invalid/"+tc.name, func(t *testing.T) {
			to := tc.to
			appErr := to.IsValid(timeOffTestNow)
			require.NotNil(t, appErr)
			assert.Equal(t, tc.id, appErr.Id)
			assert.Equal(t, http.StatusBadRequest, appErr.StatusCode)
		})
	}
}

func TestTimeOffPreSave(t *testing.T) {
	to := TimeOff{
		StartDate:    "2026-12-21",
		EndDate:      "2026-12-28",
		BackupUserId: "  " + NewId() + "\n",
		Note:         " \uFEFF Family trip \t",
	}
	backup := strings.TrimSpace(to.BackupUserId)

	to.PreSave()

	assert.Equal(t, "Family trip", to.Note)
	assert.Equal(t, backup, to.BackupUserId)
	assert.Equal(t, "2026-12-21", to.StartDate)
	assert.Equal(t, "2026-12-28", to.EndDate)
}

func TestUserTimeOffProps(t *testing.T) {
	window := &TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28", BackupUserId: NewId(), Note: "Family trip"}

	t.Run("set stores JSON under props.timeOff and get reads it back", func(t *testing.T) {
		u := &User{Id: NewId()}
		require.NoError(t, u.SetTimeOff(window))

		raw, ok := u.Props["timeOff"]
		require.True(t, ok)
		assert.JSONEq(t, `{"start_date":"2026-12-21","end_date":"2026-12-28","backup_user_id":"`+window.BackupUserId+`","note":"Family trip"}`, raw)

		got := u.GetTimeOff()
		require.NotNil(t, got)
		assert.Equal(t, *window, *got)
	})

	t.Run("set replaces the previous window and keeps other props", func(t *testing.T) {
		u := &User{Id: NewId(), Props: StringMap{UserPropsKeyCustomStatus: `{"emoji":"palm_tree","text":"Away"}`}}
		require.NoError(t, u.SetTimeOff(window))
		second := &TimeOff{StartDate: "2027-01-04", EndDate: "2027-01-08"}
		require.NoError(t, u.SetTimeOff(second))

		got := u.GetTimeOff()
		require.NotNil(t, got)
		assert.Equal(t, *second, *got)
		assert.Equal(t, `{"emoji":"palm_tree","text":"Away"}`, u.Props[UserPropsKeyCustomStatus])
	})

	t.Run("get fills missing optional fields with empty strings", func(t *testing.T) {
		u := &User{Id: NewId(), Props: StringMap{UserPropsKeyTimeOff: `{"start_date":"2026-12-21","end_date":"2026-12-28"}`}}
		got := u.GetTimeOff()
		require.NotNil(t, got)
		assert.Equal(t, TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28"}, *got)
	})

	for name, props := range map[string]StringMap{
		"nil props":          nil,
		"missing key":        {},
		"empty string":       {UserPropsKeyTimeOff: ""},
		"not JSON":           {UserPropsKeyTimeOff: "out next week"},
		"wrong types":        {UserPropsKeyTimeOff: `{"start_date":1,"end_date":2}`},
		"missing start date": {UserPropsKeyTimeOff: `{"end_date":"2026-12-28"}`},
		"malformed date":     {UserPropsKeyTimeOff: `{"start_date":"next monday","end_date":"2026-12-28"}`},
		"JSON array":         {UserPropsKeyTimeOff: `[]`},
	} {
		t.Run("get returns nil for "+name, func(t *testing.T) {
			u := &User{Id: NewId(), Props: props}
			assert.NotPanics(t, func() {
				assert.Nil(t, u.GetTimeOff())
			})
		})
	}

	t.Run("get returns nil for dates that don't exist on the calendar", func(t *testing.T) {
		windows := map[string][2]string{
			"valid window":            {"2026-12-21", "2026-12-28"},
			"valid leap day":          {"2028-02-29", "2028-03-01"},
			"start February 30":       {"2026-02-30", "2026-03-02"},
			"start month 13":          {"2026-13-01", "2026-12-28"},
			"start month 00":          {"2026-00-10", "2026-12-28"},
			"end day 00":              {"2026-12-21", "2026-12-00"},
			"end day 32":              {"2026-12-21", "2026-12-32"},
			"end February 29 in 2027": {"2027-02-20", "2027-02-29"},
		}
		got := map[string]bool{}
		for name, dates := range windows {
			u := &User{Id: NewId(), Props: StringMap{UserPropsKeyTimeOff: `{"start_date":"` + dates[0] + `","end_date":"` + dates[1] + `"}`}}
			got[name] = u.GetTimeOff() != nil
		}
		assert.Equal(t, map[string]bool{
			"valid window":            true,
			"valid leap day":          true,
			"start February 30":       false,
			"start month 13":          false,
			"start month 00":          false,
			"end day 00":              false,
			"end day 32":              false,
			"end February 29 in 2027": false,
		}, got)
	})

	t.Run("get returns nil for a bot even when the prop is valid", func(t *testing.T) {
		u := &User{Id: NewId(), IsBot: true}
		raw, err := json.Marshal(window)
		require.NoError(t, err)
		u.Props = StringMap{UserPropsKeyTimeOff: string(raw)}
		assert.Nil(t, u.GetTimeOff())
	})

	t.Run("clear deletes the key instead of blanking it and keeps other props", func(t *testing.T) {
		u := &User{Id: NewId(), Props: StringMap{"other": "value"}}
		require.NoError(t, u.SetTimeOff(window))

		u.ClearTimeOff()

		_, ok := u.Props[UserPropsKeyTimeOff]
		assert.False(t, ok, "props.timeOff should be deleted")
		assert.Equal(t, "value", u.Props["other"])
	})

	t.Run("clear on a user without props does not panic", func(t *testing.T) {
		u := &User{Id: NewId()}
		assert.NotPanics(t, u.ClearTimeOff)
		assert.Nil(t, u.GetTimeOff())
	})
}

func TestUserSanitizeInputDropsTimeOff(t *testing.T) {
	for _, isAdmin := range []bool{false, true} {
		u := &User{
			Props: StringMap{
				UserPropsKeyTimeOff:      `{"start_date":"2026-12-21","end_date":"2026-12-28","backup_user_id":"","note":""}`,
				UserPropsKeyCustomStatus: `{"emoji":"palm_tree","text":"Away"}`,
			},
		}

		u.SanitizeInput(isAdmin)

		_, ok := u.Props[UserPropsKeyTimeOff]
		assert.False(t, ok, "props.timeOff must not be accepted on create (isAdmin=%v)", isAdmin)
		assert.Equal(t, `{"emoji":"palm_tree","text":"Away"}`, u.Props[UserPropsKeyCustomStatus])
	}
}
