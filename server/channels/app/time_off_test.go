// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/model"
)

// futureTimeOff returns a window that starts next week, so it never trips the "already over" rule.
func futureTimeOff() *model.TimeOff {
	start := time.Now().UTC().AddDate(0, 0, 7)
	return &model.TimeOff{
		StartDate: start.Format("2006-01-02"),
		EndDate:   start.AddDate(0, 0, 4).Format("2006-01-02"),
	}
}

// seedTimeOffProp writes props.timeOff directly, bypassing the time-off API.
func seedTimeOffProp(tb testing.TB, th *TestHelper, userID string, raw string) {
	tb.Helper()
	user, appErr := th.App.GetUser(userID)
	require.Nil(tb, appErr)
	user.MakeNonNil()
	user.Props[model.UserPropsKeyTimeOff] = raw
	_, appErr = th.App.UpdateUser(th.Context, user, false)
	require.Nil(tb, appErr)
}

func TestSetTimeOff(t *testing.T) {
	th := Setup(t).InitBasic(t)

	t.Run("saves the window under props.timeOff and returns the normalized object", func(t *testing.T) {
		window := futureTimeOff()
		window.BackupUserId = "  " + th.BasicUser2.Id + " "
		window.Note = "  Family trip \uFEFF"

		saved, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, window)
		require.Nil(t, appErr)
		require.NotNil(t, saved)
		assert.Equal(t, window.StartDate, saved.StartDate)
		assert.Equal(t, window.EndDate, saved.EndDate)
		assert.Equal(t, th.BasicUser2.Id, saved.BackupUserId)
		assert.Equal(t, "Family trip", saved.Note)

		user, err := th.App.GetUser(th.BasicUser.Id)
		require.Nil(t, err)
		raw, ok := user.Props[model.UserPropsKeyTimeOff]
		require.True(t, ok)
		var stored model.TimeOff
		require.NoError(t, json.Unmarshal([]byte(raw), &stored))
		assert.Equal(t, *saved, stored)
	})

	t.Run("saving again replaces the previous window", func(t *testing.T) {
		first := futureTimeOff()
		_, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, first)
		require.Nil(t, appErr)

		second := futureTimeOff()
		second.EndDate = first.StartDate
		second.Note = "Shorter trip"
		_, appErr = th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, second)
		require.Nil(t, appErr)

		user, err := th.App.GetUser(th.BasicUser.Id)
		require.Nil(t, err)
		got := user.GetTimeOff()
		require.NotNil(t, got)
		assert.Equal(t, second.EndDate, got.EndDate)
		assert.Equal(t, "Shorter trip", got.Note)
	})

	t.Run("an admin can save a window on someone else's behalf", func(t *testing.T) {
		_, appErr := th.App.SetTimeOff(th.Context, th.SystemAdminUser.Id, th.BasicUser2.Id, futureTimeOff())
		require.Nil(t, appErr)

		user, err := th.App.GetUser(th.BasicUser2.Id)
		require.Nil(t, err)
		assert.NotNil(t, user.GetTimeOff())
	})

	t.Run("an invalid window is rejected with the model's error", func(t *testing.T) {
		window := futureTimeOff()
		window.StartDate, window.EndDate = window.EndDate, window.StartDate

		saved, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, window)
		assert.Nil(t, saved)
		require.NotNil(t, appErr)
		assert.Equal(t, "api.user.time_off.end_before_start.app_error", appErr.Id)
		assert.Equal(t, http.StatusBadRequest, appErr.StatusCode)
	})

	t.Run("a bot target is rejected", func(t *testing.T) {
		bot := th.CreateBot(t)

		_, appErr := th.App.SetTimeOff(th.Context, th.SystemAdminUser.Id, bot.UserId, futureTimeOff())
		require.NotNil(t, appErr)
		assert.Equal(t, "api.user.time_off.target_is_bot.app_error", appErr.Id)
		assert.Equal(t, http.StatusBadRequest, appErr.StatusCode)
	})

	t.Run("a deactivated target can still be given a window", func(t *testing.T) {
		target := th.CreateUser(t)
		_, appErr := th.App.UpdateActive(th.Context, target, false)
		require.Nil(t, appErr)

		_, appErr = th.App.SetTimeOff(th.Context, th.SystemAdminUser.Id, target.Id, futureTimeOff())
		assert.Nil(t, appErr)
	})

	t.Run("a backup id that is not a valid id is rejected", func(t *testing.T) {
		window := futureTimeOff()
		window.BackupUserId = "not-an-id"

		_, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, window)
		require.NotNil(t, appErr)
		assert.Equal(t, "api.user.time_off.backup_invalid.app_error", appErr.Id)
		assert.Equal(t, http.StatusBadRequest, appErr.StatusCode)
	})

	t.Run("the target cannot be their own backup", func(t *testing.T) {
		window := futureTimeOff()
		window.BackupUserId = th.BasicUser.Id

		_, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, window)
		require.NotNil(t, appErr)
		assert.Equal(t, "api.user.time_off.backup_is_self.app_error", appErr.Id)
		assert.Equal(t, http.StatusBadRequest, appErr.StatusCode)
	})

	t.Run("an admin cannot make the target their own backup either", func(t *testing.T) {
		window := futureTimeOff()
		window.BackupUserId = th.BasicUser2.Id

		_, appErr := th.App.SetTimeOff(th.Context, th.SystemAdminUser.Id, th.BasicUser2.Id, window)
		require.NotNil(t, appErr)
		assert.Equal(t, "api.user.time_off.backup_is_self.app_error", appErr.Id)
	})

	t.Run("a visible, active person is accepted as backup", func(t *testing.T) {
		window := futureTimeOff()
		window.BackupUserId = th.BasicUser2.Id

		saved, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, window)
		require.Nil(t, appErr)
		require.NotNil(t, saved)
		assert.Equal(t, th.BasicUser2.Id, saved.BackupUserId)
	})
}

func TestSetTimeOffBackupUnavailableIsUniform(t *testing.T) {
	th := Setup(t).InitBasic(t)

	deactivated := th.CreateUser(t)
	th.LinkUserToTeam(t, deactivated, th.BasicTeam)
	_, appErr := th.App.UpdateActive(th.Context, deactivated, false)
	require.Nil(t, appErr)

	bot := th.CreateBot(t)

	// Without view_members on system_user, the caller only sees people who share a team or channel.
	th.RemovePermissionFromRole(t, model.PermissionViewMembers.Id, model.SystemUserRoleId)
	t.Cleanup(func() { th.AddPermissionToRole(t, model.PermissionViewMembers.Id, model.SystemUserRoleId) })
	invisible := th.CreateUser(t)
	canSee, appErr := th.App.UserCanSeeOtherUser(th.Context, th.BasicUser.Id, invisible.Id)
	require.Nil(t, appErr)
	require.False(t, canSee, "test setup: the caller must not be able to see this user")

	causes := map[string]string{
		"not found":   model.NewId(),
		"not visible": invisible.Id,
		"deactivated": deactivated.Id,
		"bot":         bot.UserId,
	}

	var reference *model.AppError
	for name, backupID := range causes {
		t.Run(name, func(t *testing.T) {
			window := futureTimeOff()
			window.BackupUserId = backupID

			saved, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, th.BasicUser.Id, window)
			assert.Nil(t, saved)
			require.NotNil(t, appErr)
			assert.Equal(t, "api.user.time_off.backup_unavailable.app_error", appErr.Id)
			assert.Equal(t, http.StatusBadRequest, appErr.StatusCode)
			assert.Empty(t, appErr.DetailedError, "the cause must not leak through DetailedError")
			assert.NotContains(t, appErr.Error(), backupID)

			if reference == nil {
				reference = appErr
				return
			}
			assert.Equal(t, reference.Id, appErr.Id)
			assert.Equal(t, reference.Message, appErr.Message)
			assert.Equal(t, reference.StatusCode, appErr.StatusCode)
			assert.Equal(t, reference.DetailedError, appErr.DetailedError)
			assert.Equal(t, reference.Error(), appErr.Error())
		})
	}

	t.Run("visibility is judged from the caller, so an admin can pick someone the target cannot see", func(t *testing.T) {
		window := futureTimeOff()
		window.BackupUserId = invisible.Id

		_, appErr := th.App.SetTimeOff(th.Context, th.SystemAdminUser.Id, th.BasicUser.Id, window)
		assert.Nil(t, appErr)
	})
}

func TestRemoveTimeOff(t *testing.T) {
	th := Setup(t).InitBasic(t)

	t.Run("deletes props.timeOff and keeps other props", func(t *testing.T) {
		seedTimeOffProp(t, th, th.BasicUser.Id, `{"start_date":"2026-12-21","end_date":"2026-12-28","backup_user_id":"","note":""}`)
		user, appErr := th.App.GetUser(th.BasicUser.Id)
		require.Nil(t, appErr)
		user.Props["other"] = "value"
		_, appErr = th.App.UpdateUser(th.Context, user, false)
		require.Nil(t, appErr)

		require.Nil(t, th.App.RemoveTimeOff(th.Context, th.BasicUser.Id))

		user, appErr = th.App.GetUser(th.BasicUser.Id)
		require.Nil(t, appErr)
		_, ok := user.Props[model.UserPropsKeyTimeOff]
		assert.False(t, ok, "props.timeOff should be deleted, not blanked")
		assert.Equal(t, "value", user.Props["other"])
	})

	t.Run("succeeds when nothing is set", func(t *testing.T) {
		user, appErr := th.App.GetUser(th.BasicUser2.Id)
		require.Nil(t, appErr)
		_, ok := user.Props[model.UserPropsKeyTimeOff]
		require.False(t, ok)
		updateAt := user.UpdateAt

		require.Nil(t, th.App.RemoveTimeOff(th.Context, th.BasicUser2.Id))

		user, appErr = th.App.GetUser(th.BasicUser2.Id)
		require.Nil(t, appErr)
		assert.Equal(t, updateAt, user.UpdateAt, "clearing an unset window should not write the user")
	})

	t.Run("an unknown user is not found", func(t *testing.T) {
		appErr := th.App.RemoveTimeOff(th.Context, model.NewId())
		require.NotNil(t, appErr)
		assert.Equal(t, http.StatusNotFound, appErr.StatusCode)
	})
}

func TestConvertBotToUserDropsTimeOff(t *testing.T) {
	th := Setup(t).InitBasic(t)

	t.Run("a window carried over from before a user-to-bot conversion does not come back", func(t *testing.T) {
		user := th.CreateUser(t)
		seedTimeOffProp(t, th, user.Id, `{"start_date":"2026-12-21","end_date":"2026-12-28","backup_user_id":"","note":""}`)
		user, appErr := th.App.GetUser(user.Id)
		require.Nil(t, appErr)

		bot, appErr := th.App.ConvertUserToBot(th.Context, user)
		require.Nil(t, appErr)

		converted, appErr := th.App.ConvertBotToUser(th.Context, bot, &model.UserPatch{Password: model.NewPointer(model.NewTestPassword())}, false)
		require.Nil(t, appErr)
		_, ok := converted.Props[model.UserPropsKeyTimeOff]
		assert.False(t, ok)

		stored, appErr := th.App.GetUser(user.Id)
		require.Nil(t, appErr)
		_, ok = stored.Props[model.UserPropsKeyTimeOff]
		assert.False(t, ok)
	})

	t.Run("a window injected through the conversion patch is dropped", func(t *testing.T) {
		bot := th.CreateBot(t)
		patch := &model.UserPatch{
			Password: model.NewPointer(model.NewTestPassword()),
			Props: model.StringMap{
				model.UserPropsKeyTimeOff: `{"start_date":"2026-12-21","end_date":"9999-12-28","backup_user_id":"","note":""}`,
				"other":                   "value",
			},
		}

		converted, appErr := th.App.ConvertBotToUser(th.Context, bot, patch, false)
		require.Nil(t, appErr)
		_, ok := converted.Props[model.UserPropsKeyTimeOff]
		assert.False(t, ok)
		assert.Equal(t, "value", converted.Props["other"])
	})
}
