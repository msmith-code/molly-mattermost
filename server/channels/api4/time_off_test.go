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

// timeOffDates fixes "today" once, so a test that runs across UTC midnight
// doesn't compare dates computed on two different days.
func timeOffDates() func(daysFromToday int) string {
	today := time.Now().UTC()
	return func(daysFromToday int) string {
		return today.AddDate(0, 0, daysFromToday).Format(model.TimeOffDateLayout)
	}
}

func TestSetUserTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	timeOffDate := timeOffDates()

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

	t.Run("system admins can set a deactivated user's time off", func(t *testing.T) {
		deactivated := th.CreateUser(t)
		th.UpdateActiveUser(t, deactivated, false)

		onBehalf := validTimeOff()
		onBehalf.BackupUserId = ""
		_, resp, err := th.SystemAdminClient.SetUserTimeOff(context.Background(), deactivated.Id, onBehalf)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
	})

	t.Run("bots can't take time off", func(t *testing.T) {
		th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableBotAccountCreation = true })
		bot := th.CreateBotWithSystemAdminClient(t)

		onBehalf := validTimeOff()
		onBehalf.BackupUserId = ""
		_, resp, err := th.SystemAdminClient.SetUserTimeOff(context.Background(), bot.UserId, onBehalf)
		CheckErrorID(t, err, "app.time_off.target_bot.app_error")
		CheckBadRequestStatus(t, resp)
	})

	t.Run("user managers", func(t *testing.T) {
		managerClient := createUserManagerClient(t, th)
		onBehalf := validTimeOff()
		onBehalf.BackupUserId = ""

		t.Run("can set a regular user's time off", func(t *testing.T) {
			saved, resp, err := managerClient.SetUserTimeOff(context.Background(), th.BasicUser2.Id, onBehalf)
			require.NoError(t, err)
			CheckOKStatus(t, resp)
			assert.Equal(t, onBehalf, saved)
		})

		t.Run("can't set a system admin's time off", func(t *testing.T) {
			_, resp, err := managerClient.SetUserTimeOff(context.Background(), th.SystemAdminUser.Id, onBehalf)
			require.Error(t, err)
			CheckForbiddenStatus(t, resp)
		})

		t.Run("get forbidden rather than not found for an unknown user", func(t *testing.T) {
			_, resp, err := managerClient.SetUserTimeOff(context.Background(), model.NewId(), onBehalf)
			require.Error(t, err)
			CheckForbiddenStatus(t, resp)
		})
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
	timeOffDate := timeOffDates()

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

	t.Run("system admins can clear a bot's time off", func(t *testing.T) {
		th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableBotAccountCreation = true })
		bot := th.CreateBotWithSystemAdminClient(t)

		resp, err := th.SystemAdminClient.RemoveUserTimeOff(context.Background(), bot.UserId)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
	})

	t.Run("user managers can't clear a system admin's time off", func(t *testing.T) {
		managerClient := createUserManagerClient(t, th)

		resp, err := managerClient.RemoveUserTimeOff(context.Background(), th.SystemAdminUser.Id)
		require.Error(t, err)
		CheckForbiddenStatus(t, resp)
	})

	t.Run("requires a session", func(t *testing.T) {
		anonymous := th.CreateClient()
		resp, err := anonymous.RemoveUserTimeOff(context.Background(), th.BasicUser.Id)
		require.Error(t, err)
		CheckUnauthorizedStatus(t, resp)
	})
}

// createUserManagerClient logs in a new user whose only extra permission is
// edit_other_users, through the system_user_manager role.
func createUserManagerClient(t *testing.T, th *TestHelper) *model.Client4 {
	t.Helper()

	th.AddPermissionToRole(t, model.PermissionEditOtherUsers.Id, model.SystemUserManagerRoleId)
	t.Cleanup(func() {
		th.RemovePermissionFromRole(t, model.PermissionEditOtherUsers.Id, model.SystemUserManagerRoleId)
	})

	manager := th.CreateUser(t)
	_, appErr := th.App.UpdateUserRoles(th.Context, manager.Id, model.SystemUserRoleId+" "+model.SystemUserManagerRoleId, false)
	require.Nil(t, appErr)

	managerClient := th.CreateClient()
	_, _, err := managerClient.Login(context.Background(), manager.Email, manager.Password)
	require.NoError(t, err)

	return managerClient
}

func TestSetUserTimeOffBackupVisibility(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	timeOffDate := timeOffDates()

	th.App.UpdateConfig(func(cfg *model.Config) {
		*cfg.GuestAccountsSettings.Enable = true
		*cfg.ServiceSettings.EnableBotAccountCreation = true
	})
	th.App.Srv().SetLicense(model.NewTestLicense())
	guest, guestClient := th.CreateGuestAndClient(t)

	withBackup := func(backupUserId string) *model.TimeOff {
		return &model.TimeOff{
			StartDate:    timeOffDate(7),
			EndDate:      timeOffDate(11),
			BackupUserId: backupUserId,
		}
	}

	t.Run("guests can name someone they share a channel with", func(t *testing.T) {
		_, resp, err := guestClient.SetUserTimeOff(context.Background(), guest.Id, withBackup(th.BasicUser.Id))
		require.NoError(t, err)
		CheckOKStatus(t, resp)
	})

	hiddenDeactivated := th.CreateUser(t)
	th.UpdateActiveUser(t, hiddenDeactivated, false)

	for name, backupUserId := range map[string]string{
		"an active user":     th.CreateUser(t).Id,
		"a deactivated user": hiddenDeactivated.Id,
		"a bot":              th.CreateBotWithSystemAdminClient(t).UserId,
		"an unknown id":      model.NewId(),
	} {
		t.Run("guests get not found for "+name+" they can't see", func(t *testing.T) {
			_, resp, err := guestClient.SetUserTimeOff(context.Background(), guest.Id, withBackup(backupUserId))
			CheckErrorID(t, err, "app.time_off.backup_user_not_found.app_error")
			CheckBadRequestStatus(t, resp)
		})
	}
}

func TestGenericUserUpdatesKeepTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	timeOffDate := timeOffDates()

	window := &model.TimeOff{StartDate: timeOffDate(1), EndDate: timeOffDate(3)}
	forged := `{"start_date":"2000-01-01","end_date":"2000-01-02","backup_user_id":"","note":""}`

	getStoredUser := func(t *testing.T) *model.User {
		t.Helper()
		user, _, err := th.Client.GetUser(context.Background(), th.BasicUser.Id, "")
		require.NoError(t, err)
		return user
	}

	t.Run("patch can't add time off but still updates other props", func(t *testing.T) {
		patched, _, err := th.Client.PatchUser(context.Background(), th.BasicUser.Id, &model.UserPatch{
			Props: model.StringMap{model.UserPropsKeyTimeOff: forged, "favorite_color": "teal"},
		})
		require.NoError(t, err)
		assert.Equal(t, "teal", patched.Props["favorite_color"])

		_, exists := getStoredUser(t).Props[model.UserPropsKeyTimeOff]
		assert.False(t, exists)
	})

	propsThatTouchTimeOff := map[string]model.StringMap{
		"replacing it": {model.UserPropsKeyTimeOff: forged},
		"removing it":  {},
	}

	t.Run("patch can't change time off", func(t *testing.T) {
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, window)
		require.NoError(t, err)

		for name, props := range propsThatTouchTimeOff {
			t.Run(name, func(t *testing.T) {
				_, _, err := th.Client.PatchUser(context.Background(), th.BasicUser.Id, &model.UserPatch{Props: props})
				require.NoError(t, err)
				assert.Equal(t, window, getStoredUser(t).GetTimeOff())
			})
		}
	})

	t.Run("update can't change time off", func(t *testing.T) {
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, window)
		require.NoError(t, err)

		for name, props := range propsThatTouchTimeOff {
			t.Run(name, func(t *testing.T) {
				user := getStoredUser(t)
				user.Props = props
				_, _, err := th.Client.UpdateUser(context.Background(), user)
				require.NoError(t, err)
				assert.Equal(t, window, getStoredUser(t).GetTimeOff())
			})
		}
	})

	t.Run("a client sending back a stale copy of the user keeps the latest time off", func(t *testing.T) {
		_, _, err := th.Client.PatchUser(context.Background(), th.BasicUser.Id, &model.UserPatch{
			Props: model.StringMap{"favorite_color": "teal"},
		})
		require.NoError(t, err)
		stale := getStoredUser(t)
		require.NotEmpty(t, stale.Props, "an empty props map is left out of the patch and wouldn't overwrite anything")

		latest := &model.TimeOff{StartDate: timeOffDate(10), EndDate: timeOffDate(12)}
		_, _, err = th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, latest)
		require.NoError(t, err)

		_, _, err = th.Client.PatchUser(context.Background(), th.BasicUser.Id, &model.UserPatch{
			Props:    stale.Props,
			Timezone: model.StringMap{"useAutomaticTimezone": "true", "automaticTimezone": "Asia/Tokyo", "manualTimezone": ""},
		})
		require.NoError(t, err)
		assert.Equal(t, latest, getStoredUser(t).GetTimeOff())
	})
}

func TestUserTimeOffWebsocketEvents(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	timeOffDate := timeOffDates()

	teammateClient := th.CreateClient()
	th.LoginBasic2WithClient(t, teammateClient)
	webSocketClient := th.CreateConnectedWebSocketClientWithClient(t, teammateClient)
	resp := <-webSocketClient.ResponseChannel
	require.Equal(t, model.StatusOk, resp.Status)

	window := &model.TimeOff{
		StartDate:    timeOffDate(7),
		EndDate:      timeOffDate(11),
		BackupUserId: th.BasicUser2.Id,
		Note:         "Family trip",
	}

	t.Run("teammates hear about new time off", func(t *testing.T) {
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, window)
		require.NoError(t, err)

		assertExpectedWebsocketEvent(t, webSocketClient, model.WebsocketEventUserUpdated, func(event *model.WebSocketEvent) {
			eventUser, ok := event.GetData()["user"].(*model.User)
			require.True(t, ok, "expected user")
			assert.Equal(t, th.BasicUser.Id, eventUser.Id)
			assert.Equal(t, window, eventUser.GetTimeOff())
		})
	})

	t.Run("teammates hear when time off is cleared", func(t *testing.T) {
		_, err := th.Client.RemoveUserTimeOff(context.Background(), th.BasicUser.Id)
		require.NoError(t, err)

		assertExpectedWebsocketEvent(t, webSocketClient, model.WebsocketEventUserUpdated, func(event *model.WebSocketEvent) {
			eventUser, ok := event.GetData()["user"].(*model.User)
			require.True(t, ok, "expected user")
			assert.Equal(t, th.BasicUser.Id, eventUser.Id)
			assert.Nil(t, eventUser.GetTimeOff())
		})
	})
}
