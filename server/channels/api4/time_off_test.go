// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package api4

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/model"
)

func timeOffDate(daysFromToday int) string {
	return time.Now().UTC().AddDate(0, 0, daysFromToday).Format(model.TimeOffDateLayout)
}

func TestSetUserTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	validTimeOff := func() *model.TimeOff {
		return &model.TimeOff{
			StartDate:    timeOffDate(7),
			EndDate:      timeOffDate(11),
			BackupUserId: th.BasicUser2.Id,
			Note:         "Family trip",
		}
	}

	t.Run("sets own time off and returns the saved window", func(t *testing.T) {
		saved, resp, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, validTimeOff())
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		assert.Equal(t, validTimeOff(), saved)

		user, _, err := th.Client.GetUser(context.Background(), th.BasicUser.Id, "")
		require.NoError(t, err)
		assert.Equal(t, validTimeOff(), user.GetTimeOff())
	})

	t.Run("replaces the previous window and trims the note", func(t *testing.T) {
		replacement := &model.TimeOff{
			StartDate: timeOffDate(30),
			EndDate:   timeOffDate(30),
			Note:      "  Dentist  ",
		}
		saved, resp, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, replacement)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		require.NotNil(t, saved)
		assert.Equal(t, "Dentist", saved.Note)

		user, _, err := th.Client.GetUser(context.Background(), th.BasicUser.Id, "")
		require.NoError(t, err)
		require.NotNil(t, user.GetTimeOff())
		assert.Equal(t, timeOffDate(30), user.GetTimeOff().StartDate)
		assert.Equal(t, "", user.GetTimeOff().BackupUserId)
		assert.Equal(t, "Dentist", user.GetTimeOff().Note)
	})

	t.Run("teammates can see the window on the user object", func(t *testing.T) {
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, validTimeOff())
		require.NoError(t, err)

		teammateClient := th.CreateClient()
		th.LoginBasic2WithClient(t, teammateClient)
		user, _, err := teammateClient.GetUser(context.Background(), th.BasicUser.Id, "")
		require.NoError(t, err)
		assert.Equal(t, validTimeOff(), user.GetTimeOff())
	})

	t.Run("regular users cannot set someone else's time off", func(t *testing.T) {
		_, resp, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser2.Id, validTimeOff())
		require.Error(t, err)
		CheckForbiddenStatus(t, resp)
	})

	t.Run("system admins can set time off on someone's behalf", func(t *testing.T) {
		onBehalf := validTimeOff()
		onBehalf.BackupUserId = ""
		saved, resp, err := th.SystemAdminClient.SetUserTimeOff(context.Background(), th.BasicUser2.Id, onBehalf)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		assert.Equal(t, onBehalf, saved)
	})

	t.Run("system admins get not found for an unknown user", func(t *testing.T) {
		_, resp, err := th.SystemAdminClient.SetUserTimeOff(context.Background(), model.NewId(), validTimeOff())
		require.Error(t, err)
		CheckNotFoundStatus(t, resp)
	})

	t.Run("rejects invalid windows with a specific error", func(t *testing.T) {
		for _, tc := range []struct {
			name    string
			mutate  func(*model.TimeOff)
			errorId string
		}{
			{"missing start date", func(to *model.TimeOff) { to.StartDate = "" }, "model.time_off.is_valid.start_date.app_error"},
			{"impossible end date", func(to *model.TimeOff) { to.EndDate = "2026-02-30" }, "model.time_off.is_valid.end_date.app_error"},
			{"end before start", func(to *model.TimeOff) { to.StartDate = timeOffDate(10); to.EndDate = timeOffDate(9) }, "model.time_off.is_valid.date_order.app_error"},
			{"longer than 365 days", func(to *model.TimeOff) { to.StartDate = timeOffDate(1); to.EndDate = timeOffDate(366) }, "model.time_off.is_valid.too_long.app_error"},
			{"already over", func(to *model.TimeOff) { to.StartDate = timeOffDate(-10); to.EndDate = timeOffDate(-2) }, "model.time_off.is_valid.in_past.app_error"},
			{"note too long", func(to *model.TimeOff) { to.Note = strings.Repeat("a", model.TimeOffNoteMaxRunes+1) }, "model.time_off.is_valid.note.app_error"},
			{"backup is yourself", func(to *model.TimeOff) { to.BackupUserId = th.BasicUser.Id }, "app.time_off.backup_user_self.app_error"},
			{"backup does not exist", func(to *model.TimeOff) { to.BackupUserId = model.NewId() }, "app.time_off.backup_user_not_found.app_error"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				to := validTimeOff()
				tc.mutate(to)
				_, resp, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, to)
				CheckErrorID(t, err, tc.errorId)
				CheckBadRequestStatus(t, resp)
			})
		}
	})

	t.Run("rejects a deactivated backup", func(t *testing.T) {
		deactivated := th.CreateUser(t)
		th.UpdateActiveUser(t, deactivated, false)

		to := validTimeOff()
		to.BackupUserId = deactivated.Id
		_, resp, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, to)
		CheckErrorID(t, err, "app.time_off.backup_user_inactive.app_error")
		CheckBadRequestStatus(t, resp)
	})

	t.Run("rejects a bot as backup", func(t *testing.T) {
		th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableBotAccountCreation = true })
		bot := th.CreateBotWithSystemAdminClient(t)

		to := validTimeOff()
		to.BackupUserId = bot.UserId
		_, resp, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, to)
		CheckErrorID(t, err, "app.time_off.backup_user_bot.app_error")
		CheckBadRequestStatus(t, resp)
	})

	t.Run("rejects a malformed body", func(t *testing.T) {
		resp, err := th.Client.DoAPIPut(context.Background(), "/users/"+th.BasicUser.Id+"/time_off", "{not json")
		require.Error(t, err)
		CheckBadRequestStatus(t, model.BuildResponse(resp))
	})

	t.Run("requires a session", func(t *testing.T) {
		anonymous := th.CreateClient()
		_, resp, err := anonymous.SetUserTimeOff(context.Background(), th.BasicUser.Id, validTimeOff())
		require.Error(t, err)
		CheckUnauthorizedStatus(t, resp)
	})
}

func TestRemoveUserTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	setTimeOff := func(t *testing.T, client *model.Client4, userId string) {
		t.Helper()
		_, resp, err := client.SetUserTimeOff(context.Background(), userId, &model.TimeOff{
			StartDate: timeOffDate(1),
			EndDate:   timeOffDate(3),
		})
		require.NoError(t, err)
		CheckOKStatus(t, resp)
	}

	t.Run("clears own time off", func(t *testing.T) {
		setTimeOff(t, th.Client, th.BasicUser.Id)

		resp, err := th.Client.RemoveUserTimeOff(context.Background(), th.BasicUser.Id)
		require.NoError(t, err)
		CheckOKStatus(t, resp)

		user, _, err := th.Client.GetUser(context.Background(), th.BasicUser.Id, "")
		require.NoError(t, err)
		assert.Nil(t, user.GetTimeOff())
		_, exists := user.Props[model.UserPropsKeyTimeOff]
		assert.False(t, exists)
	})

	t.Run("clearing when nothing is set succeeds", func(t *testing.T) {
		resp, err := th.Client.RemoveUserTimeOff(context.Background(), th.BasicUser.Id)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
	})

	t.Run("regular users cannot clear someone else's time off", func(t *testing.T) {
		resp, err := th.Client.RemoveUserTimeOff(context.Background(), th.BasicUser2.Id)
		require.Error(t, err)
		CheckForbiddenStatus(t, resp)
	})

	t.Run("system admins can clear time off on someone's behalf", func(t *testing.T) {
		setTimeOff(t, th.SystemAdminClient, th.BasicUser2.Id)

		resp, err := th.SystemAdminClient.RemoveUserTimeOff(context.Background(), th.BasicUser2.Id)
		require.NoError(t, err)
		CheckOKStatus(t, resp)

		user, _, err := th.SystemAdminClient.GetUser(context.Background(), th.BasicUser2.Id, "")
		require.NoError(t, err)
		assert.Nil(t, user.GetTimeOff())
	})

	t.Run("requires a session", func(t *testing.T) {
		anonymous := th.CreateClient()
		resp, err := anonymous.RemoveUserTimeOff(context.Background(), th.BasicUser.Id)
		require.Error(t, err)
		CheckUnauthorizedStatus(t, resp)
	})
}
