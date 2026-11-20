// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package api4

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/v8/channels/app"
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

	t.Run("rejects a malformed user id", func(t *testing.T) {
		_, resp, err := th.Client.SetUserTimeOff(context.Background(), "junk", validTimeOff())
		CheckErrorID(t, err, "api.context.invalid_url_param.app_error")
		CheckBadRequestStatus(t, resp)
	})
}

func TestRemoveUserTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	timeOffDate := timeOffDates()

	t.Run("clears own time off", func(t *testing.T) {
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, &model.TimeOff{
			StartDate: timeOffDate(1),
			EndDate:   timeOffDate(3),
		})
		require.NoError(t, err)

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

	t.Run("rejects a malformed user id", func(t *testing.T) {
		resp, err := th.Client.RemoveUserTimeOff(context.Background(), "junk")
		CheckErrorID(t, err, "api.context.invalid_url_param.app_error")
		CheckBadRequestStatus(t, resp)
	})
}

// TestTimeOffCallersAndTargets runs each caller against each kind of target
// for both methods, and checks what's stored afterwards: the new window after
// a successful PUT, nothing after a successful DELETE, and the previous window
// after any error.
func TestTimeOffCallersAndTargets(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	timeOffDate := timeOffDates()

	th.App.UpdateConfig(func(cfg *model.Config) {
		*cfg.GuestAccountsSettings.Enable = true
		*cfg.ServiceSettings.EnableBotAccountCreation = true
	})
	th.App.Srv().SetLicense(model.NewTestLicense())

	otherAdmin := th.CreateUser(t)
	_, appErr := th.App.UpdateUserRoles(th.Context, otherAdmin.Id, model.SystemAdminRoleId+" "+model.SystemUserRoleId, false)
	require.Nil(t, appErr)
	deactivated := th.CreateUser(t)
	th.UpdateActiveUser(t, deactivated, false)

	bot := th.CreateBotWithSystemAdminClient(t)
	botToken, _, err := th.SystemAdminClient.CreateUserAccessToken(context.Background(), bot.UserId, "time off", 0)
	require.NoError(t, err)
	botClient := th.CreateClient()
	botClient.SetToken(botToken.Token)

	managerClient := createUserManagerClient(t, th)
	_, guestClient := th.CreateGuestAndClient(t)
	anonymousClient := th.CreateClient()

	type target struct {
		name   string
		id     string
		exists bool
	}
	themselves := func(userId string) target { return target{"themselves", userId, true} }
	regular := target{"a regular user", th.BasicUser2.Id, true}
	admin := target{"a system admin", otherAdmin.Id, true}
	botTarget := target{"a bot", bot.UserId, true}
	inactive := target{"a deactivated user", deactivated.Id, true}
	unknown := target{"an unknown id", model.NewId(), false}

	previous := &model.TimeOff{StartDate: timeOffDate(20), EndDate: timeOffDate(22)}
	sent := &model.TimeOff{StartDate: timeOffDate(7), EndDate: timeOffDate(11), Note: "Family trip"}

	storeTimeOff := func(t *testing.T, userId string, timeOff *model.TimeOff) {
		t.Helper()
		user, appErr := th.App.GetUser(userId)
		require.Nil(t, appErr)
		require.NoError(t, user.SetTimeOff(timeOff))
		_, appErr = th.App.UpdateUser(th.Context, user, false)
		require.Nil(t, appErr)
	}
	storedTimeOff := func(t *testing.T, userId string) *model.TimeOff {
		t.Helper()
		user, appErr := th.App.GetUser(userId)
		require.Nil(t, appErr)
		return user.GetTimeOff()
	}
	checkStatus := func(t *testing.T, resp *model.Response, err error, status int, errorId string) {
		t.Helper()
		require.NotNil(t, resp)
		require.Equal(t, status, resp.StatusCode)
		if status == http.StatusOK {
			require.NoError(t, err)
			return
		}
		require.Error(t, err)
		if errorId != "" {
			CheckErrorID(t, err, errorId)
		}
	}

	const targetBot = "app.time_off.target_bot.app_error"
	for _, tc := range []struct {
		caller       string
		client       *model.Client4
		target       target
		putStatus    int
		putErrorId   string
		deleteStatus int
	}{
		{"a regular user", th.Client, themselves(th.BasicUser.Id), http.StatusOK, "", http.StatusOK},
		{"a system admin", th.SystemAdminClient, themselves(th.SystemAdminUser.Id), http.StatusOK, "", http.StatusOK},
		{"a bot", botClient, themselves(bot.UserId), http.StatusBadRequest, targetBot, http.StatusOK},

		{"a system admin", th.SystemAdminClient, regular, http.StatusOK, "", http.StatusOK},
		{"a system admin", th.SystemAdminClient, admin, http.StatusOK, "", http.StatusOK},
		{"a system admin", th.SystemAdminClient, botTarget, http.StatusBadRequest, targetBot, http.StatusOK},
		{"a system admin", th.SystemAdminClient, inactive, http.StatusOK, "", http.StatusOK},
		{"a system admin", th.SystemAdminClient, unknown, http.StatusNotFound, "", http.StatusNotFound},

		{"a user manager", managerClient, regular, http.StatusOK, "", http.StatusOK},
		{"a user manager", managerClient, admin, http.StatusForbidden, "", http.StatusForbidden},
		{"a user manager", managerClient, botTarget, http.StatusBadRequest, targetBot, http.StatusOK},
		{"a user manager", managerClient, inactive, http.StatusOK, "", http.StatusOK},
		{"a user manager", managerClient, unknown, http.StatusForbidden, "", http.StatusForbidden},

		{"another user", th.Client, regular, http.StatusForbidden, "", http.StatusForbidden},
		{"another user", th.Client, admin, http.StatusForbidden, "", http.StatusForbidden},
		{"another user", th.Client, botTarget, http.StatusForbidden, "", http.StatusForbidden},
		{"another user", th.Client, inactive, http.StatusForbidden, "", http.StatusForbidden},
		{"another user", th.Client, unknown, http.StatusForbidden, "", http.StatusForbidden},

		{"a guest", guestClient, regular, http.StatusForbidden, "", http.StatusForbidden},
		{"a guest", guestClient, admin, http.StatusForbidden, "", http.StatusForbidden},
		{"a guest", guestClient, botTarget, http.StatusForbidden, "", http.StatusForbidden},
		{"a guest", guestClient, inactive, http.StatusForbidden, "", http.StatusForbidden},
		{"a guest", guestClient, unknown, http.StatusForbidden, "", http.StatusForbidden},

		{"an anonymous client", anonymousClient, regular, http.StatusUnauthorized, "", http.StatusUnauthorized},
		{"an anonymous client", anonymousClient, admin, http.StatusUnauthorized, "", http.StatusUnauthorized},
		{"an anonymous client", anonymousClient, botTarget, http.StatusUnauthorized, "", http.StatusUnauthorized},
		{"an anonymous client", anonymousClient, inactive, http.StatusUnauthorized, "", http.StatusUnauthorized},
		{"an anonymous client", anonymousClient, unknown, http.StatusUnauthorized, "", http.StatusUnauthorized},
	} {
		t.Run(fmt.Sprintf("PUT by %s on %s", tc.caller, tc.target.name), func(t *testing.T) {
			if tc.target.exists {
				storeTimeOff(t, tc.target.id, previous)
			}

			saved, resp, err := tc.client.SetUserTimeOff(context.Background(), tc.target.id, sent)
			checkStatus(t, resp, err, tc.putStatus, tc.putErrorId)

			if tc.putStatus == http.StatusOK {
				assert.Equal(t, sent, saved)
			}
			if !tc.target.exists {
				return
			}
			if tc.putStatus == http.StatusOK {
				assert.Equal(t, sent, storedTimeOff(t, tc.target.id))
			} else {
				assert.Equal(t, previous, storedTimeOff(t, tc.target.id))
			}
		})

		t.Run(fmt.Sprintf("DELETE by %s on %s", tc.caller, tc.target.name), func(t *testing.T) {
			if tc.target.exists {
				storeTimeOff(t, tc.target.id, previous)
			}

			resp, err := tc.client.RemoveUserTimeOff(context.Background(), tc.target.id)
			checkStatus(t, resp, err, tc.deleteStatus, "")

			if !tc.target.exists {
				return
			}
			if tc.deleteStatus == http.StatusOK {
				assert.Nil(t, storedTimeOff(t, tc.target.id))
			} else {
				assert.Equal(t, previous, storedTimeOff(t, tc.target.id))
			}
		})
	}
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

	for _, tc := range []struct {
		name         string
		backupUserId string
	}{
		{"an active user", th.CreateUser(t).Id},
		{"a deactivated user", hiddenDeactivated.Id},
		{"a bot", th.CreateBotWithSystemAdminClient(t).UserId},
		{"an unknown id", model.NewId()},
	} {
		t.Run("guests get not found for "+tc.name+" they can't see", func(t *testing.T) {
			_, resp, err := guestClient.SetUserTimeOff(context.Background(), guest.Id, withBackup(tc.backupUserId))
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
	setWindow := func(t *testing.T) {
		t.Helper()
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, window)
		require.NoError(t, err)
	}

	t.Run("patch can't add time off but still updates other props", func(t *testing.T) {
		require.Nil(t, th.App.RemoveTimeOff(th.Context, th.BasicUser.Id))

		patched, _, err := th.Client.PatchUser(context.Background(), th.BasicUser.Id, &model.UserPatch{
			Props: model.StringMap{model.UserPropsKeyTimeOff: forged, "favorite_color": "teal"},
		})
		require.NoError(t, err)
		assert.Equal(t, "teal", patched.Props["favorite_color"])

		_, exists := getStoredUser(t).Props[model.UserPropsKeyTimeOff]
		assert.False(t, exists)
	})

	// An empty props map would be dropped by omitempty before it reached the
	// server, so the "removing it" case sends another prop without the key.
	propsThatTouchTimeOff := []struct {
		name  string
		props model.StringMap
	}{
		{"replacing it", model.StringMap{model.UserPropsKeyTimeOff: forged}},
		{"removing it", model.StringMap{"favorite_color": "teal"}},
	}

	t.Run("patch can't change time off", func(t *testing.T) {
		for _, tc := range propsThatTouchTimeOff {
			t.Run(tc.name, func(t *testing.T) {
				setWindow(t)

				_, _, err := th.Client.PatchUser(context.Background(), th.BasicUser.Id, &model.UserPatch{Props: tc.props})
				require.NoError(t, err)
				assert.Equal(t, window, getStoredUser(t).GetTimeOff())
			})
		}
	})

	t.Run("update can't change time off", func(t *testing.T) {
		for _, tc := range propsThatTouchTimeOff {
			t.Run(tc.name, func(t *testing.T) {
				setWindow(t)

				user := getStoredUser(t)
				user.Props = tc.props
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

func TestCreateUserIgnoresTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	th.App.UpdateConfig(func(cfg *model.Config) { *cfg.TeamSettings.EnableOpenServer = true })

	forged := `{"start_date":"2026-01-01","end_date":"2037-01-01","backup_user_id":"","note":"forged"}`

	for _, tc := range []struct {
		name   string
		client *model.Client4
	}{
		{"signing up", th.CreateClient()},
		{"a system admin creating a user", th.SystemAdminClient},
	} {
		t.Run(tc.name+" can't set time off but keeps other props", func(t *testing.T) {
			created, resp, err := tc.client.CreateUser(context.Background(), &model.User{
				Email:    th.GenerateTestEmail(),
				Username: GenerateTestUsername(),
				Password: model.NewTestPassword(),
				Props:    model.StringMap{model.UserPropsKeyTimeOff: forged, "favorite_color": "teal"},
			})
			require.NoError(t, err)
			CheckCreatedStatus(t, resp)

			stored, appErr := th.App.GetUser(created.Id)
			require.Nil(t, appErr)
			assert.Equal(t, "teal", stored.Props["favorite_color"])
			assert.NotContains(t, stored.Props, model.UserPropsKeyTimeOff)
		})
	}
}

func TestConvertBotToUserIgnoresTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableBotAccountCreation = true })
	bot := th.CreateBotWithSystemAdminClient(t)

	forged := `{"start_date":"2026-01-01","end_date":"2037-01-01","backup_user_id":"","note":"forged"}`
	_, resp, err := th.SystemAdminClient.ConvertBotToUser(context.Background(), bot.UserId, &model.UserPatch{
		Password: new(model.NewTestPassword()),
		Props:    model.StringMap{model.UserPropsKeyTimeOff: forged, "favorite_color": "teal"},
	}, false)
	require.NoError(t, err)
	CheckOKStatus(t, resp)

	stored, appErr := th.App.GetUser(bot.UserId)
	require.Nil(t, appErr)
	assert.False(t, stored.IsBot)
	assert.Equal(t, "teal", stored.Props["favorite_color"])
	assert.NotContains(t, stored.Props, model.UserPropsKeyTimeOff)
}

func TestConvertUserToBotClearsTimeOff(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	timeOffDate := timeOffDates()

	user := th.CreateUser(t)
	_, _, err := th.SystemAdminClient.SetUserTimeOff(context.Background(), user.Id, &model.TimeOff{
		StartDate: timeOffDate(7),
		EndDate:   timeOffDate(11),
	})
	require.NoError(t, err)

	_, resp, err := th.SystemAdminClient.ConvertUserToBot(context.Background(), user.Id)
	require.NoError(t, err)
	CheckOKStatus(t, resp)

	stored, appErr := th.App.GetUser(user.Id)
	require.Nil(t, appErr)
	assert.True(t, stored.IsBot)
	assert.NotContains(t, stored.Props, model.UserPropsKeyTimeOff)
}

func TestTimeOffAuditRecords(t *testing.T) {
	logFile, err := os.CreateTemp("", "time_off_audit.log")
	require.NoError(t, err)
	defer os.Remove(logFile.Name())

	options := []app.Option{app.WithLicense(model.NewTestLicense("advanced_logging"))}
	th := SetupWithServerOptionsAndConfig(t, options, func(cfg *model.Config) {
		cfg.ExperimentalAuditSettings.FileEnabled = new(true)
		cfg.ExperimentalAuditSettings.FileName = new(logFile.Name())
	})
	th.LoginBasic(t)
	timeOffDate := timeOffDates()

	const note = "Medical leave"
	first := &model.TimeOff{StartDate: timeOffDate(7), EndDate: timeOffDate(9), Note: note}
	second := &model.TimeOff{StartDate: timeOffDate(14), EndDate: timeOffDate(15), Note: note}
	for _, timeOff := range []*model.TimeOff{first, second} {
		_, resp, setErr := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, timeOff)
		require.NoError(t, setErr)
		CheckOKStatus(t, resp)
	}
	_, err = th.Client.RemoveUserTimeOff(context.Background(), th.BasicUser.Id)
	require.NoError(t, err)
	_, _, err = th.Client.PatchUser(context.Background(), th.BasicUser.Id, &model.UserPatch{Props: model.StringMap{
		model.UserPropsKeyTimeOff: `{"start_date":20261221,"end_date":20261224,"note":"` + note + `"}`,
	}})
	require.NoError(t, err)

	require.NoError(t, th.Server.Audit.Flush())
	require.NoError(t, logFile.Sync())
	data, err := io.ReadAll(logFile)
	require.NoError(t, err)

	var priorStates []map[string]any
	for line := range strings.SplitSeq(strings.TrimSpace(string(data)), "\n") {
		var record struct {
			EventName string `json:"event_name"`
			Status    string `json:"status"`
			Event     struct {
				PriorState map[string]any `json:"prior_state"`
			} `json:"event"`
		}
		require.NoError(t, json.Unmarshal([]byte(line), &record))
		if (record.EventName == model.AuditEventSetUserTimeOff || record.EventName == model.AuditEventRemoveUserTimeOff) && record.Status == model.AuditStatusSuccess {
			priorStates = append(priorStates, record.Event.PriorState)
		}
	}
	auditable := func(timeOff *model.TimeOff) map[string]any {
		return map[string]any{"start_date": timeOff.StartDate, "end_date": timeOff.EndDate, "backup_user_id": ""}
	}
	require.Len(t, priorStates, 3)
	assert.Empty(t, priorStates[0], "the first set replaces nothing")
	assert.Equal(t, auditable(first), priorStates[1], "a set records the window it replaced")
	assert.Equal(t, auditable(second), priorStates[2], "a clear records the window it cleared")
	assert.NotContains(t, string(data), note)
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
	assertUserUpdated := func(t *testing.T, timeOff *model.TimeOff) {
		t.Helper()
		assertExpectedWebsocketEvent(t, webSocketClient, model.WebsocketEventUserUpdated, func(event *model.WebSocketEvent) {
			eventUser, ok := event.GetData()["user"].(*model.User)
			require.True(t, ok, "expected user")
			assert.Equal(t, th.BasicUser.Id, eventUser.Id)
			assert.Equal(t, timeOff, eventUser.GetTimeOff())
		})
	}

	t.Run("teammates hear about new time off", func(t *testing.T) {
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, window)
		require.NoError(t, err)
		assertUserUpdated(t, window)
	})

	t.Run("teammates hear when time off is cleared", func(t *testing.T) {
		_, _, err := th.Client.SetUserTimeOff(context.Background(), th.BasicUser.Id, window)
		require.NoError(t, err)
		assertUserUpdated(t, window)

		_, err = th.Client.RemoveUserTimeOff(context.Background(), th.BasicUser.Id)
		require.NoError(t, err)
		assertUserUpdated(t, nil)
	})
}
