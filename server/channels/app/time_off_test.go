// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
	"maps"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/model"
)

// The API layer writes the patch or user it handed to the app into the audit
// record after the app returns, so the app mustn't edit the caller's props.
func TestGenericUserUpdatesLeaveTheCallersPropsAlone(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	today := time.Now().UTC()
	window := &model.TimeOff{
		StartDate: today.AddDate(0, 0, 1).Format(model.TimeOffDateLayout),
		EndDate:   today.AddDate(0, 0, 3).Format(model.TimeOffDateLayout),
	}
	forged := `{"start_date":"2000-01-01","end_date":"2000-01-02","backup_user_id":"","note":""}`

	for _, tc := range []struct {
		name         string
		storedWindow bool
		props        model.StringMap
	}{
		{"a forged window stays in what the caller sent", false, model.StringMap{model.UserPropsKeyTimeOff: forged, "favorite_color": "teal"}},
		{"the stored window isn't added to what the caller sent", true, model.StringMap{"favorite_color": "teal"}},
	} {
		setUp := func(t *testing.T) model.StringMap {
			t.Helper()
			require.Nil(t, th.App.RemoveTimeOff(th.Context, th.BasicUser.Id))
			if tc.storedWindow {
				_, appErr := th.App.SetTimeOff(th.Context, th.BasicUser.Id, window)
				require.Nil(t, appErr)
			}
			return maps.Clone(tc.props)
		}

		t.Run("PatchUser: "+tc.name, func(t *testing.T) {
			sent := setUp(t)

			_, appErr := th.App.PatchUser(th.Context, th.BasicUser.Id, &model.UserPatch{Props: sent}, false)
			require.Nil(t, appErr)
			assert.Equal(t, tc.props, sent)
		})

		t.Run("UpdateUserAsUser: "+tc.name, func(t *testing.T) {
			sent := setUp(t)
			user, appErr := th.App.GetUser(th.BasicUser.Id)
			require.Nil(t, appErr)
			user.Props = sent

			_, appErr = th.App.UpdateUserAsUser(th.Context, user, false)
			require.Nil(t, appErr)
			assert.Equal(t, tc.props, sent)
		})
	}
}
