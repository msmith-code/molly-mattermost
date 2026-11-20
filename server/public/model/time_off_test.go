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

func TestTimeOffIsValid(t *testing.T) {
	now := time.Date(2026, time.November, 19, 21, 0, 0, 0, time.UTC)

	validTimeOff := func() *TimeOff {
		return &TimeOff{
			StartDate:    "2026-12-21",
			EndDate:      "2026-12-28",
			BackupUserId: NewId(),
			Note:         "Family trip",
		}
	}

	t.Run("accepts valid windows", func(t *testing.T) {
		for name, mutate := range map[string]func(*TimeOff){
			"full window":                  func(*TimeOff) {},
			"no backup and no note":        func(to *TimeOff) { to.BackupUserId = ""; to.Note = "" },
			"single day":                   func(to *TimeOff) { to.StartDate = "2026-12-21"; to.EndDate = "2026-12-21" },
			"leap day":                     func(to *TimeOff) { to.StartDate = "2028-02-29"; to.EndDate = "2028-02-29" },
			"ends yesterday in UTC":        func(to *TimeOff) { to.StartDate = "2026-11-17"; to.EndDate = "2026-11-18" },
			"exactly 365 days":             func(to *TimeOff) { to.StartDate = "2027-01-01"; to.EndDate = "2027-12-31" },
			"100 character note":           func(to *TimeOff) { to.Note = strings.Repeat("a", TimeOffNoteMaxRunes) },
			"100 emoji count as 100 runes": func(to *TimeOff) { to.Note = strings.Repeat("🌴", TimeOffNoteMaxRunes) },
		} {
			t.Run(name, func(t *testing.T) {
				to := validTimeOff()
				mutate(to)
				assert.Nil(t, to.IsValid(now))
			})
		}
	})

	t.Run("rejects invalid windows with a specific error", func(t *testing.T) {
		for _, tc := range []struct {
			name    string
			mutate  func(*TimeOff)
			errorId string
		}{
			{"missing start date", func(to *TimeOff) { to.StartDate = "" }, "model.time_off.is_valid.start_date.app_error"},
			{"start date without zero padding", func(to *TimeOff) { to.StartDate = "2026-12-1" }, "model.time_off.is_valid.start_date.app_error"},
			{"start date with a time", func(to *TimeOff) { to.StartDate = "2026-12-21T00:00:00Z" }, "model.time_off.is_valid.start_date.app_error"},
			{"impossible start date", func(to *TimeOff) { to.StartDate = "2026-02-30" }, "model.time_off.is_valid.start_date.app_error"},
			{"missing end date", func(to *TimeOff) { to.EndDate = "" }, "model.time_off.is_valid.end_date.app_error"},
			{"impossible end date", func(to *TimeOff) { to.EndDate = "2026-13-01" }, "model.time_off.is_valid.end_date.app_error"},
			{"end before start", func(to *TimeOff) { to.StartDate = "2026-12-28"; to.EndDate = "2026-12-21" }, "model.time_off.is_valid.date_order.app_error"},
			{"366 days", func(to *TimeOff) { to.StartDate = "2027-01-01"; to.EndDate = "2028-01-01" }, "model.time_off.is_valid.too_long.app_error"},
			{"over before yesterday in UTC", func(to *TimeOff) { to.StartDate = "2026-11-10"; to.EndDate = "2026-11-17" }, "model.time_off.is_valid.in_past.app_error"},
			{"101 character note", func(to *TimeOff) { to.Note = strings.Repeat("a", TimeOffNoteMaxRunes+1) }, "model.time_off.is_valid.note.app_error"},
			{"malformed backup id", func(to *TimeOff) { to.BackupUserId = "not-a-user-id" }, "model.time_off.is_valid.backup_user_id.app_error"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				to := validTimeOff()
				tc.mutate(to)
				appErr := to.IsValid(now)
				require.NotNil(t, appErr)
				assert.Equal(t, tc.errorId, appErr.Id)
				assert.Equal(t, http.StatusBadRequest, appErr.StatusCode)
			})
		}
	})

	t.Run("judges the past by the UTC date when now is in another zone", func(t *testing.T) {
		// 10:00 on November 20 at UTC+14 is 20:00 on November 19 in UTC.
		nowAheadOfUTC := time.Date(2026, time.November, 20, 10, 0, 0, 0, time.FixedZone("UTC+14", 14*60*60))

		to := validTimeOff()
		to.StartDate = "2026-11-17"
		to.EndDate = "2026-11-18"
		assert.Nil(t, to.IsValid(nowAheadOfUTC))

		to.EndDate = "2026-11-17"
		appErr := to.IsValid(nowAheadOfUTC)
		require.NotNil(t, appErr)
		assert.Equal(t, "model.time_off.is_valid.in_past.app_error", appErr.Id)
	})
}

func TestTimeOffIsActiveOn(t *testing.T) {
	to := &TimeOff{StartDate: "2026-12-21", EndDate: "2026-12-28"}

	for _, tc := range []struct {
		date   string
		active bool
	}{
		{"2026-12-20", false},
		{"2026-12-21", true},
		{"2026-12-24", true},
		{"2026-12-28", true},
		{"2026-12-29", false},
	} {
		assert.Equal(t, tc.active, to.IsActiveOn(tc.date), tc.date)
	}

	t.Run("malformed windows and dates are never active", func(t *testing.T) {
		for _, tc := range []struct {
			name string
			to   *TimeOff
			date string
		}{
			{"impossible start date", &TimeOff{StartDate: "2026-02-30", EndDate: "2026-03-05"}, "2026-03-01"},
			{"blank start date", &TimeOff{StartDate: "", EndDate: "9999-99-99"}, "2026-12-24"},
			{"start date without zero padding", &TimeOff{StartDate: "2026-12-1", EndDate: "2026-12-28"}, "2026-12-24"},
			{"end before start", &TimeOff{StartDate: "2026-12-28", EndDate: "2026-12-21"}, "2026-12-24"},
			{"date with a time", to, "2026-12-24T00:00:00Z"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				assert.False(t, tc.to.IsActiveOn(tc.date), "%q to %q on %q", tc.to.StartDate, tc.to.EndDate, tc.date)
			})
		}
	})

	t.Run("years before 100 are real years", func(t *testing.T) {
		assert.True(t, (&TimeOff{StartDate: "0050-01-01", EndDate: "2030-01-01"}).IsActiveOn("2026-06-01"))
	})

	t.Run("no time off is never active", func(t *testing.T) {
		var missing *TimeOff
		active := true
		assert.NotPanics(t, func() { active = missing.IsActiveOn("2026-12-24") })
		assert.False(t, active)
	})
}

func TestTimeOffAuditable(t *testing.T) {
	backupUserId := NewId()
	to := &TimeOff{
		StartDate:    "2026-12-21",
		EndDate:      "2026-12-28",
		BackupUserId: backupUserId,
		Note:         "Medical leave",
	}

	assert.Equal(t, map[string]any{
		"start_date":     "2026-12-21",
		"end_date":       "2026-12-28",
		"backup_user_id": backupUserId,
	}, to.Auditable(), "the note is free text and stays out of audit records")
}

func TestUserAuditableLeavesOutTimeOffNote(t *testing.T) {
	backupUserId := NewId()
	newProps := func() StringMap {
		return StringMap{
			UserPropsKeyTimeOff: `{"start_date":"2026-12-21","end_date":"2026-12-28","backup_user_id":"` + backupUserId + `","note":"Medical leave"}`,
			"favorite_color":    "teal",
		}
	}

	auditables := []struct {
		name      string
		auditable func(props StringMap) map[string]any
	}{
		{"user", func(props StringMap) map[string]any { return (&User{Props: props}).Auditable() }},
		{"user patch", func(props StringMap) map[string]any { return (&UserPatch{Props: props}).Auditable() }},
	}

	for _, tc := range auditables {
		t.Run(tc.name, func(t *testing.T) {
			props := newProps()
			audited, ok := tc.auditable(props)["props"].(StringMap)
			require.True(t, ok, "props should be audited as a StringMap")

			assert.Equal(t, "teal", audited["favorite_color"])
			var timeOff map[string]any
			require.NoError(t, json.Unmarshal([]byte(audited[UserPropsKeyTimeOff]), &timeOff))
			assert.Equal(t, map[string]any{
				"start_date":     "2026-12-21",
				"end_date":       "2026-12-28",
				"backup_user_id": backupUserId,
			}, timeOff)
			assert.Equal(t, newProps(), props, "the object's own props keep the note")
		})
	}

	for _, tc := range auditables {
		t.Run(tc.name+": a value that doesn't parse is replaced, note and all", func(t *testing.T) {
			for _, value := range []string{
				`{"start_date":20261221,"end_date":20261228,"note":"Medical leave"}`,
				`{"start_date":"2026-12-21","end_date":"2026-12-28","note":"Medical leave"}x`,
				`["Medical leave"]`,
				`"Medical leave"`,
				`Medical leave`,
			} {
				audited, ok := tc.auditable(StringMap{UserPropsKeyTimeOff: value})["props"].(StringMap)
				require.True(t, ok, "props should be audited as a StringMap")
				assert.Equal(t, "<unparseable>", audited[UserPropsKeyTimeOff], value)
			}
		})
	}
}

func TestUserSanitizeInputDropsTimeOff(t *testing.T) {
	for _, isAdmin := range []bool{false, true} {
		user := &User{Props: StringMap{
			UserPropsKeyTimeOff: `{"start_date":"2026-12-21","end_date":"2026-12-28"}`,
			"favorite_color":    "teal",
		}}
		user.SanitizeInput(isAdmin)
		assert.Equal(t, StringMap{"favorite_color": "teal"}, user.Props, "isAdmin=%v", isAdmin)
	}
}

func TestTimeOffPreSave(t *testing.T) {
	to := &TimeOff{
		StartDate:    "2026-12-21",
		EndDate:      "2026-12-28",
		BackupUserId: "  " + NewId() + "  ",
		Note:         "  " + strings.Repeat("a", TimeOffNoteMaxRunes) + "  ",
	}

	to.PreSave()

	assert.Equal(t, strings.Repeat("a", TimeOffNoteMaxRunes), to.Note)
	assert.Len(t, to.BackupUserId, 26)
	assert.Nil(t, to.IsValid(time.Date(2026, time.November, 19, 0, 0, 0, 0, time.UTC)))
}

func TestUserTimeOffProps(t *testing.T) {
	user := &User{}
	assert.Nil(t, user.GetTimeOff())

	timeOff := &TimeOff{
		StartDate:    "2026-12-21",
		EndDate:      "2026-12-28",
		BackupUserId: NewId(),
		Note:         "Family trip",
	}
	require.NoError(t, user.SetTimeOff(timeOff))
	assert.Equal(t, timeOff, user.GetTimeOff())

	var stored TimeOff
	require.NoError(t, json.Unmarshal([]byte(user.Props[UserPropsKeyTimeOff]), &stored))
	assert.Equal(t, *timeOff, stored)

	user.ClearTimeOff()
	_, exists := user.Props[UserPropsKeyTimeOff]
	assert.False(t, exists, "clearing should remove the prop rather than leave an empty value")
	assert.Nil(t, user.GetTimeOff())
}

func TestValidateTimeOff(t *testing.T) {
	user := &User{Id: NewId()}
	assert.True(t, user.ValidateTimeOff(), "nil props are valid")

	user.Props = StringMap{UserPropsKeyTimeOff: ""}
	assert.True(t, user.ValidateTimeOff(), "an empty value means no time off")

	user.Props[UserPropsKeyTimeOff] = `{"start_date":"2026-12-21","end_date":"2026-12-28"}`
	assert.True(t, user.ValidateTimeOff())

	user.Props[UserPropsKeyTimeOff] = "out until monday"
	assert.True(t, user.ValidateTimeOff(), "unparseable windows are treated as no time off")

	user.Props[UserPropsKeyTimeOff] = `{"start_date": 20261221}`
	assert.True(t, user.ValidateTimeOff(), "unparseable windows are treated as no time off")
}

func TestUserIsValidAllowsMalformedTimeOff(t *testing.T) {
	user := User{
		Id:       NewId(),
		CreateAt: GetMillis(),
		UpdateAt: GetMillis(),
		Username: NewUsername(),
		Email:    "user@example.com",
	}
	require.Nil(t, user.IsValid())

	user.Props = StringMap{UserPropsKeyTimeOff: `{"start_date":"2026-12-21","end_date":"2026-12-28"}`}
	require.Nil(t, user.IsValid())

	user.Props[UserPropsKeyTimeOff] = "{not json"
	require.Nil(t, user.IsValid(), "unparseable time off must not block profile updates")
}
