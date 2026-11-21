// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package api4

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/shared/i18n"
)

func TestTimeOffErrorIdsAreTranslated(t *testing.T) {
	setupTimeOffTest(t)
	for _, id := range []string{
		"api.user.time_off.invalid_body.app_error",
		"api.user.time_off.invalid_start_date.app_error",
		"api.user.time_off.invalid_end_date.app_error",
		"api.user.time_off.end_before_start.app_error",
		"api.user.time_off.too_long.app_error",
		"api.user.time_off.in_past.app_error",
		"api.user.time_off.note_too_long.app_error",
		"api.user.time_off.backup_invalid.app_error",
		"api.user.time_off.backup_is_self.app_error",
		"api.user.time_off.backup_unavailable.app_error",
		"api.user.time_off.target_is_bot.app_error",
	} {
		t.Run(id, func(t *testing.T) {
			assert.NotEqual(t, id, i18n.T(id), "missing English string in server/i18n/en.json")
		})
	}
}

const timeOffSeedJSON = `{"start_date":"2026-12-21","end_date":"2026-12-28","backup_user_id":"","note":"seeded"}`

// nextWeekTimeOff returns next Monday through Friday (UTC), as in the ticket's journey.
func nextWeekTimeOff() *model.TimeOff {
	today := time.Now().UTC()
	daysUntilMonday := (8 - int(today.Weekday())) % 7
	if daysUntilMonday == 0 {
		daysUntilMonday = 7
	}
	monday := today.AddDate(0, 0, daysUntilMonday)
	return &model.TimeOff{
		StartDate: monday.Format("2006-01-02"),
		EndDate:   monday.AddDate(0, 0, 4).Format("2006-01-02"),
	}
}

func setupTimeOffTest(tb testing.TB) *TestHelper {
	th := Setup(tb).InitBasic(tb)
	th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableBotAccountCreation = true })
	return th
}

func loginTimeOffClient(tb testing.TB, th *TestHelper, user *model.User) *model.Client4 {
	tb.Helper()
	client := th.CreateClient()
	_, _, err := client.Login(context.Background(), user.Email, user.Password)
	require.NoError(tb, err)
	return client
}

// createEditOtherUsersUser returns a user who has edit_other_users but not manage_system.
func createEditOtherUsersUser(tb testing.TB, th *TestHelper) *model.User {
	tb.Helper()
	th.AddPermissionToRole(tb, model.PermissionEditOtherUsers.Id, model.SystemUserManagerRoleId)
	user := th.CreateUser(tb)
	_, appErr := th.App.UpdateUserRoles(th.Context, user.Id, model.SystemUserRoleId+" "+model.SystemUserManagerRoleId, false)
	require.Nil(tb, appErr)
	require.True(tb, th.App.HasPermissionTo(user.Id, model.PermissionEditOtherUsers))
	require.False(tb, th.App.HasPermissionTo(user.Id, model.PermissionManageSystem))
	return user
}

func botTimeOffClient(tb testing.TB, th *TestHelper, botUserID string) *model.Client4 {
	tb.Helper()
	th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableUserAccessTokens = true })
	token, appErr := th.App.CreateUserAccessToken(th.Context, &model.UserAccessToken{UserId: botUserID, Description: "time off test"})
	require.Nil(tb, appErr)
	client := th.CreateClient()
	client.SetToken(token.Token)
	return client
}

func seedTimeOff(tb testing.TB, th *TestHelper, userID, raw string) {
	tb.Helper()
	user, appErr := th.App.GetUser(userID)
	require.Nil(tb, appErr)
	user.MakeNonNil()
	user.Props[model.UserPropsKeyTimeOff] = raw
	_, appErr = th.App.UpdateUser(th.Context, user, false)
	require.Nil(tb, appErr)
}

func storedTimeOff(tb testing.TB, th *TestHelper, userID string) (string, bool) {
	tb.Helper()
	user, appErr := th.App.GetUser(userID)
	require.Nil(tb, appErr)
	raw, ok := user.Props[model.UserPropsKeyTimeOff]
	return raw, ok
}

func appErrorOf(tb testing.TB, err error) *model.AppError {
	tb.Helper()
	require.Error(tb, err)
	var appErr *model.AppError
	require.True(tb, errors.As(err, &appErr), "expected a model.AppError, got %T: %v", err, err)
	return appErr
}

// TestTimeOffJourney follows the "Journey to validate" section of RMFB-1.
func TestTimeOffJourney(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()

	userA := th.BasicUser
	userB := th.BasicUser2
	userC := th.CreateUser(t)
	th.LinkUserToTeam(t, userC, th.BasicTeam)
	clientA := th.Client
	clientC := loginTimeOffClient(t, th, userC)

	window := nextWeekTimeOff()
	window.BackupUserId = userB.Id
	window.Note = "Family trip"

	t.Run("1. A sets their own time off with B as backup", func(t *testing.T) {
		saved, resp, err := clientA.SetUserTimeOff(ctx, userA.Id, window)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		require.NotNil(t, saved)
		assert.Equal(t, *window, *saved)

		user, _, err := clientA.GetUser(ctx, userA.Id, "")
		require.NoError(t, err)
		got := user.GetTimeOff()
		require.NotNil(t, got)
		assert.Equal(t, *window, *got)
	})

	t.Run("2. C sees the same window on A's user object", func(t *testing.T) {
		user, _, err := clientC.GetUser(ctx, userA.Id, "")
		require.NoError(t, err)
		got := user.GetTimeOff()
		require.NotNil(t, got)
		assert.Equal(t, *window, *got)
	})

	t.Run("3. C cannot set A's time off", func(t *testing.T) {
		_, resp, err := clientC.SetUserTimeOff(ctx, userA.Id, nextWeekTimeOff())
		require.Error(t, err)
		CheckForbiddenStatus(t, resp)
	})

	t.Run("4. a system admin sets A's time off on A's behalf", func(t *testing.T) {
		onBehalf := nextWeekTimeOff()
		onBehalf.Note = "Set by HR"
		saved, resp, err := th.SystemAdminClient.SetUserTimeOff(ctx, userA.Id, onBehalf)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		require.NotNil(t, saved)
		assert.Equal(t, "Set by HR", saved.Note)
	})

	// Step 5 (every invalid case returns 400 with a distinct id) is TestSetUserTimeOffValidation.

	t.Run("6. A clears the time off and props.timeOff is gone", func(t *testing.T) {
		resp, err := clientA.RemoveUserTimeOff(ctx, userA.Id)
		require.NoError(t, err)
		CheckOKStatus(t, resp)

		user, _, err := clientC.GetUser(ctx, userA.Id, "")
		require.NoError(t, err)
		_, ok := user.Props[model.UserPropsKeyTimeOff]
		assert.False(t, ok)
	})
}

func TestSetUserTimeOffValidation(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()

	deactivated := th.CreateUser(t)
	th.LinkUserToTeam(t, deactivated, th.BasicTeam)
	_, appErr := th.App.UpdateActive(th.Context, deactivated, false)
	require.Nil(t, appErr)

	todayUTC := time.Now().UTC()
	date := func(days int) string { return todayUTC.AddDate(0, 0, days).Format("2006-01-02") }

	cases := []struct {
		name string
		to   model.TimeOff
		id   string
	}{
		{"missing start date", model.TimeOff{EndDate: date(5)}, "api.user.time_off.invalid_start_date.app_error"},
		{"start date not YYYY-MM-DD", model.TimeOff{StartDate: "2026-2-3", EndDate: date(5)}, "api.user.time_off.invalid_start_date.app_error"},
		{"start date not a real date", model.TimeOff{StartDate: "2026-02-30", EndDate: date(5)}, "api.user.time_off.invalid_start_date.app_error"},
		{"missing end date", model.TimeOff{StartDate: date(1)}, "api.user.time_off.invalid_end_date.app_error"},
		{"end before start", model.TimeOff{StartDate: date(5), EndDate: date(1)}, "api.user.time_off.end_before_start.app_error"},
		{"longer than 365 days", model.TimeOff{StartDate: date(1), EndDate: date(366)}, "api.user.time_off.too_long.app_error"},
		{"already over everywhere", model.TimeOff{StartDate: date(-10), EndDate: date(-2)}, "api.user.time_off.in_past.app_error"},
		{"note longer than 100 code points", model.TimeOff{StartDate: date(1), EndDate: date(5), Note: strings.Repeat("😀", 101)}, "api.user.time_off.note_too_long.app_error"},
		{"backup id is not an id", model.TimeOff{StartDate: date(1), EndDate: date(5), BackupUserId: "nope"}, "api.user.time_off.backup_invalid.app_error"},
		{"backup is the same person", model.TimeOff{StartDate: date(1), EndDate: date(5), BackupUserId: th.BasicUser.Id}, "api.user.time_off.backup_is_self.app_error"},
		{"backup does not exist", model.TimeOff{StartDate: date(1), EndDate: date(5), BackupUserId: model.NewId()}, "api.user.time_off.backup_unavailable.app_error"},
		{"backup is deactivated", model.TimeOff{StartDate: date(1), EndDate: date(5), BackupUserId: deactivated.Id}, "api.user.time_off.backup_unavailable.app_error"},
	}

	seenIDs := map[string]bool{}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			to := tc.to
			saved, resp, err := th.Client.SetUserTimeOff(ctx, th.BasicUser.Id, &to)
			assert.Nil(t, saved)
			CheckBadRequestStatus(t, resp)
			CheckErrorID(t, err, tc.id)
			seenIDs[tc.id] = true
		})
	}

	t.Run("each rule in criterion 4 has its own error id", func(t *testing.T) {
		assert.Len(t, seenIDs, 9)
	})

	t.Run("a body that is not JSON is rejected", func(t *testing.T) {
		resp, err := th.Client.DoAPIPut(ctx, "/users/me/time_off", "not json")
		require.Error(t, err)
		require.NotNil(t, resp)
		assert.Equal(t, http.StatusBadRequest, resp.StatusCode)
		CheckErrorID(t, err, "api.user.time_off.invalid_body.app_error")
	})

	t.Run("a rejected window leaves the stored one unchanged", func(t *testing.T) {
		seedTimeOff(t, th, th.BasicUser.Id, timeOffSeedJSON)
		_, resp, _ := th.Client.SetUserTimeOff(ctx, th.BasicUser.Id, &model.TimeOff{StartDate: date(5), EndDate: date(1)})
		CheckBadRequestStatus(t, resp)
		raw, ok := storedTimeOff(t, th, th.BasicUser.Id)
		require.True(t, ok)
		assert.Equal(t, timeOffSeedJSON, raw)
	})

	t.Run("the response is the normalized saved object", func(t *testing.T) {
		to := nextWeekTimeOff()
		to.Note = "  Family trip \n"
		saved, resp, err := th.Client.SetUserTimeOff(ctx, "me", to)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		require.NotNil(t, saved)
		assert.Equal(t, "Family trip", saved.Note)
		assert.Equal(t, "", saved.BackupUserId)
	})
}

func TestSetUserTimeOffBackupErrorsDoNotLeak(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()

	// Developer mode keeps DetailedError in responses, so this is the worst case for leaks.
	th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableDeveloper = true })

	deactivated := th.CreateUser(t)
	th.LinkUserToTeam(t, deactivated, th.BasicTeam)
	_, appErr := th.App.UpdateActive(th.Context, deactivated, false)
	require.Nil(t, appErr)
	bot := th.CreateBotWithSystemAdminClient(t)

	th.RemovePermissionFromRole(t, model.PermissionViewMembers.Id, model.SystemUserRoleId)
	t.Cleanup(func() { th.AddPermissionToRole(t, model.PermissionViewMembers.Id, model.SystemUserRoleId) })
	invisible := th.CreateUser(t)
	canSee, appErr := th.App.UserCanSeeOtherUser(th.Context, th.BasicUser.Id, invisible.Id)
	require.Nil(t, appErr)
	require.False(t, canSee, "test setup: BasicUser must not be able to see this user")

	causes := []struct{ name, backupID string }{
		{"not found", model.NewId()},
		{"not visible to the caller", invisible.Id},
		{"deactivated", deactivated.Id},
		{"bot", bot.UserId},
	}

	var bodies []model.AppError
	for _, cause := range causes {
		t.Run(cause.name, func(t *testing.T) {
			to := nextWeekTimeOff()
			to.BackupUserId = cause.backupID
			_, resp, err := th.Client.SetUserTimeOff(ctx, th.BasicUser.Id, to)
			CheckBadRequestStatus(t, resp)
			got := appErrorOf(t, err)
			assert.Equal(t, "api.user.time_off.backup_unavailable.app_error", got.Id)
			assert.Empty(t, got.DetailedError)
			assert.NotContains(t, got.Message, cause.backupID)

			// RequestId is unique per request; everything else must match exactly.
			normalized := *got
			normalized.RequestId = ""
			bodies = append(bodies, normalized)
		})
	}

	t.Run("all four causes return the same error body", func(t *testing.T) {
		require.Len(t, bodies, len(causes))
		for i := 1; i < len(bodies); i++ {
			assert.Equal(t, bodies[0].ToJSON(), bodies[i].ToJSON())
		}
	})
}

func TestTimeOffPermissions(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()

	regular := th.BasicUser
	regularClient := th.Client
	other := th.BasicUser2

	editor := createEditOtherUsersUser(t, th)
	editorClient := loginTimeOffClient(t, th, editor)

	otherAdmin := th.CreateUser(t)
	_, appErr := th.App.UpdateUserRoles(th.Context, otherAdmin.Id, model.SystemUserRoleId+" "+model.SystemAdminRoleId, false)
	require.Nil(t, appErr)

	th.App.Srv().SetLicense(model.NewTestLicense("guests"))
	th.App.UpdateConfig(func(cfg *model.Config) { *cfg.GuestAccountsSettings.Enable = true })
	guest := th.CreateUser(t)
	_, appErr = th.App.UpdateUserRoles(th.Context, guest.Id, model.SystemGuestRoleId, false)
	require.Nil(t, appErr)
	th.LinkUserToTeam(t, guest, th.BasicTeam)
	guestClient := loginTimeOffClient(t, th, guest)

	ownedBot, appErr := th.App.CreateBot(th.Context, &model.Bot{Username: "bot" + model.NewId(), OwnerId: regular.Id})
	require.Nil(t, appErr)
	botClient := botTimeOffClient(t, th, ownedBot.UserId)

	deactivated := th.CreateUser(t)
	_, appErr = th.App.UpdateActive(th.Context, deactivated, false)
	require.Nil(t, appErr)

	anonymous := th.CreateClient()
	unknownID := model.NewId()

	rows := []struct {
		name      string
		client    *model.Client4
		targetID  string
		putStatus int
		putErrID  string
		delStatus int
	}{
		{"user on themselves by id", regularClient, regular.Id, http.StatusOK, "", http.StatusOK},
		{"user on themselves via me", regularClient, "me", http.StatusOK, "", http.StatusOK},
		{"guest on themselves", guestClient, guest.Id, http.StatusOK, "", http.StatusOK},
		{"regular user on another regular user", regularClient, other.Id, http.StatusForbidden, "", http.StatusForbidden},
		{"regular user on a system admin", regularClient, th.SystemAdminUser.Id, http.StatusForbidden, "", http.StatusForbidden},
		{"edit_other_users on a regular user", editorClient, other.Id, http.StatusOK, "", http.StatusOK},
		{"edit_other_users on a system admin", editorClient, th.SystemAdminUser.Id, http.StatusForbidden, "", http.StatusForbidden},
		{"system admin on a regular user", th.SystemAdminClient, other.Id, http.StatusOK, "", http.StatusOK},
		{"system admin on another system admin", th.SystemAdminClient, otherAdmin.Id, http.StatusOK, "", http.StatusOK},
		{"system admin on a bot", th.SystemAdminClient, ownedBot.UserId, http.StatusBadRequest, "api.user.time_off.target_is_bot.app_error", http.StatusOK},
		{"edit_other_users on a bot", editorClient, ownedBot.UserId, http.StatusBadRequest, "api.user.time_off.target_is_bot.app_error", http.StatusOK},
		{"bot on itself", botClient, ownedBot.UserId, http.StatusBadRequest, "api.user.time_off.target_is_bot.app_error", http.StatusOK},
		{"bot owner without edit_other_users on the bot", regularClient, ownedBot.UserId, http.StatusForbidden, "", http.StatusForbidden},
		{"system admin on an unknown id", th.SystemAdminClient, unknownID, http.StatusNotFound, "", http.StatusNotFound},
		{"edit_other_users on an unknown id", editorClient, unknownID, http.StatusNotFound, "", http.StatusNotFound},
		{"regular user on an unknown id", regularClient, unknownID, http.StatusForbidden, "", http.StatusForbidden},
		{"anyone on a malformed id", th.SystemAdminClient, "not-a-user-id", http.StatusBadRequest, "", http.StatusBadRequest},
		{"system admin on a deactivated user", th.SystemAdminClient, deactivated.Id, http.StatusOK, "", http.StatusOK},
		{"no session", anonymous, regular.Id, http.StatusUnauthorized, "", http.StatusUnauthorized},
	}

	for _, row := range rows {
		t.Run("PUT/"+row.name, func(t *testing.T) {
			_, resp, err := row.client.SetUserTimeOff(ctx, row.targetID, nextWeekTimeOff())
			checkHTTPStatus(t, resp, row.putStatus)
			if row.putErrID != "" {
				CheckErrorID(t, err, row.putErrID)
			}
		})
		t.Run("DELETE/"+row.name, func(t *testing.T) {
			resp, _ := row.client.RemoveUserTimeOff(ctx, row.targetID)
			checkHTTPStatus(t, resp, row.delStatus)
		})
	}

	t.Run("a forbidden caller gets 403 even with an invalid body", func(t *testing.T) {
		resp, err := regularClient.DoAPIPut(ctx, "/users/"+other.Id+"/time_off", "not json")
		require.Error(t, err)
		require.NotNil(t, resp)
		assert.Equal(t, http.StatusForbidden, resp.StatusCode)
	})

	t.Run("a forbidden PUT does not change the stored window", func(t *testing.T) {
		seedTimeOff(t, th, other.Id, timeOffSeedJSON)
		_, resp, _ := regularClient.SetUserTimeOff(ctx, other.Id, nextWeekTimeOff())
		CheckForbiddenStatus(t, resp)
		raw, ok := storedTimeOff(t, th, other.Id)
		require.True(t, ok)
		assert.Equal(t, timeOffSeedJSON, raw)
	})
}

func TestRemoveUserTimeOff(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()

	t.Run("clears the window and returns status OK", func(t *testing.T) {
		seedTimeOff(t, th, th.BasicUser.Id, timeOffSeedJSON)

		resp, err := th.Client.DoAPIDelete(ctx, "/users/me/time_off")
		require.NoError(t, err)
		require.NotNil(t, resp)
		defer resp.Body.Close()
		assert.Equal(t, http.StatusOK, resp.StatusCode)
		var body map[string]string
		require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
		assert.Equal(t, map[string]string{"status": "OK"}, body)

		_, ok := storedTimeOff(t, th, th.BasicUser.Id)
		assert.False(t, ok)
	})

	t.Run("clearing when nothing is set also returns 200", func(t *testing.T) {
		fresh := th.CreateUser(t)
		_, ok := storedTimeOff(t, th, fresh.Id)
		require.False(t, ok)

		resp, err := loginTimeOffClient(t, th, fresh).RemoveUserTimeOff(ctx, "me")
		require.NoError(t, err)
		CheckOKStatus(t, resp)

		resp, err = th.SystemAdminClient.RemoveUserTimeOff(ctx, fresh.Id)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
	})
}

func TestTimeOffUserUpdatedEvent(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()

	watcher := th.CreateUser(t)
	th.LinkUserToTeam(t, watcher, th.BasicTeam)
	wsClient := th.CreateConnectedWebSocketClientWithClient(t, loginTimeOffClient(t, th, watcher))

	waitForTimeOffEvent := func(t *testing.T, wantPresent bool) {
		t.Helper()
		deadline := time.After(5 * time.Second)
		for {
			select {
			case ev := <-wsClient.EventChannel:
				if ev.EventType() != model.WebsocketEventUserUpdated {
					continue
				}
				b, err := json.Marshal(ev.GetData()["user"])
				require.NoError(t, err)
				var user model.User
				require.NoError(t, json.Unmarshal(b, &user))
				if user.Id != th.BasicUser.Id {
					continue
				}
				_, present := user.Props[model.UserPropsKeyTimeOff]
				assert.Equal(t, wantPresent, present)
				return
			case <-deadline:
				require.FailNow(t, "user_updated event was not received")
			}
		}
	}

	t.Run("setting time off broadcasts user_updated with props.timeOff", func(t *testing.T) {
		_, resp, err := th.Client.SetUserTimeOff(ctx, th.BasicUser.Id, nextWeekTimeOff())
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		waitForTimeOffEvent(t, true)
	})

	t.Run("clearing time off broadcasts user_updated without props.timeOff", func(t *testing.T) {
		resp, err := th.Client.RemoveUserTimeOff(ctx, th.BasicUser.Id)
		require.NoError(t, err)
		CheckOKStatus(t, resp)
		waitForTimeOffEvent(t, false)
	})
}

// TestTimeOffIsServerOwned covers the other write paths listed in section 6a of the plan.
func TestTimeOffIsServerOwned(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()
	injected := `{"start_date":"2026-12-21","end_date":"9999-12-28","backup_user_id":"","note":"injected"}`

	t.Run("create ignores props.timeOff", func(t *testing.T) {
		for name, client := range map[string]*model.Client4{"signup": th.CreateClient(), "admin": th.SystemAdminClient} {
			t.Run(name, func(t *testing.T) {
				user := &model.User{
					Email:    th.GenerateTestEmail(),
					Username: GenerateTestUsername(),
					Password: model.NewTestPassword(),
					Props:    model.StringMap{model.UserPropsKeyTimeOff: injected, "other": "value"},
				}
				created, _, err := client.CreateUser(ctx, user)
				require.NoError(t, err)
				_, ok := created.Props[model.UserPropsKeyTimeOff]
				assert.False(t, ok)
				_, ok = storedTimeOff(t, th, created.Id)
				assert.False(t, ok)
			})
		}
	})

	t.Run("update keeps the stored value when the client sends a different one", func(t *testing.T) {
		seedTimeOff(t, th, th.BasicUser.Id, timeOffSeedJSON)
		user, _, err := th.Client.GetUser(ctx, th.BasicUser.Id, "")
		require.NoError(t, err)
		user.Props[model.UserPropsKeyTimeOff] = injected
		user.Nickname = "updated"

		updated, _, err := th.Client.UpdateUser(ctx, user)
		require.NoError(t, err)
		assert.Equal(t, "updated", updated.Nickname)
		raw, ok := storedTimeOff(t, th, th.BasicUser.Id)
		require.True(t, ok)
		assert.Equal(t, timeOffSeedJSON, raw)
	})

	t.Run("update keeps the stored value when the client omits it", func(t *testing.T) {
		seedTimeOff(t, th, th.BasicUser.Id, timeOffSeedJSON)
		user, _, err := th.Client.GetUser(ctx, th.BasicUser.Id, "")
		require.NoError(t, err)
		delete(user.Props, model.UserPropsKeyTimeOff)

		_, _, err = th.Client.UpdateUser(ctx, user)
		require.NoError(t, err)
		raw, ok := storedTimeOff(t, th, th.BasicUser.Id)
		require.True(t, ok)
		assert.Equal(t, timeOffSeedJSON, raw)
	})

	t.Run("update cannot add a window when none is stored", func(t *testing.T) {
		user, _, err := th.SystemAdminClient.GetUser(ctx, th.BasicUser2.Id, "")
		require.NoError(t, err)
		user.MakeNonNil()
		user.Props[model.UserPropsKeyTimeOff] = injected

		_, _, updateErr := th.SystemAdminClient.UpdateUser(ctx, user)
		require.NoError(t, updateErr)
		_, ok := storedTimeOff(t, th, th.BasicUser2.Id)
		assert.False(t, ok)
	})

	t.Run("patch keeps the stored value whether the key is changed, omitted or props are absent", func(t *testing.T) {
		seedTimeOff(t, th, th.BasicUser.Id, timeOffSeedJSON)

		patched, _, err := th.Client.PatchUser(ctx, th.BasicUser.Id, &model.UserPatch{
			Props: model.StringMap{model.UserPropsKeyTimeOff: injected, "other": "x"},
		})
		require.NoError(t, err)
		assert.Equal(t, "x", patched.Props["other"])
		raw, ok := storedTimeOff(t, th, th.BasicUser.Id)
		require.True(t, ok)
		assert.Equal(t, timeOffSeedJSON, raw)

		_, _, err = th.Client.PatchUser(ctx, th.BasicUser.Id, &model.UserPatch{Props: model.StringMap{"other": "y"}})
		require.NoError(t, err)
		raw, ok = storedTimeOff(t, th, th.BasicUser.Id)
		require.True(t, ok)
		assert.Equal(t, timeOffSeedJSON, raw)

		_, _, err = th.Client.PatchUser(ctx, th.BasicUser.Id, &model.UserPatch{Nickname: model.NewPointer("patched")})
		require.NoError(t, err)
		raw, ok = storedTimeOff(t, th, th.BasicUser.Id)
		require.True(t, ok)
		assert.Equal(t, timeOffSeedJSON, raw)
	})

	t.Run("converting a bot to a user drops props.timeOff", func(t *testing.T) {
		bot := th.CreateBotWithSystemAdminClient(t)
		seedTimeOff(t, th, bot.UserId, timeOffSeedJSON)

		user, _, err := th.SystemAdminClient.ConvertBotToUser(ctx, bot.UserId, &model.UserPatch{
			Password: model.NewPointer(model.NewTestPassword()),
			Props:    model.StringMap{model.UserPropsKeyTimeOff: injected},
		}, false)
		require.NoError(t, err)
		_, ok := user.Props[model.UserPropsKeyTimeOff]
		assert.False(t, ok)
		_, ok = storedTimeOff(t, th, bot.UserId)
		assert.False(t, ok)
	})

	t.Run("converting a user to a bot hides the window from readers", func(t *testing.T) {
		user := th.CreateUser(t)
		seedTimeOff(t, th, user.Id, timeOffSeedJSON)

		_, _, err := th.SystemAdminClient.ConvertUserToBot(ctx, user.Id)
		require.NoError(t, err)
		botUser, _, err := th.SystemAdminClient.GetUser(ctx, user.Id, "")
		require.NoError(t, err)
		require.True(t, botUser.IsBot)
		assert.Nil(t, botUser.GetTimeOff())
	})
}
