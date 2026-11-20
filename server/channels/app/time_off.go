// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
	"net/http"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/shared/mlog"
	"github.com/mattermost/mattermost/server/public/shared/request"
)

// SetTimeOff validates and saves userID's time-off window on behalf of callerID,
// whose visibility decides whether the backup user can be used.
func (a *App) SetTimeOff(rctx request.CTX, callerID, userID string, timeOff *model.TimeOff) (*model.TimeOff, *model.AppError) {
	user, appErr := a.GetUser(userID)
	if appErr != nil {
		return nil, appErr
	}
	if user.IsBot {
		return nil, model.NewAppError("SetTimeOff", "api.user.time_off.target_is_bot.app_error", nil, "", http.StatusBadRequest)
	}

	normalized := *timeOff
	normalized.PreSave()
	if appErr := normalized.IsValid(time.Now()); appErr != nil {
		return nil, appErr
	}
	if appErr := a.validateTimeOffBackup(rctx, callerID, userID, normalized.BackupUserId); appErr != nil {
		return nil, appErr
	}

	if err := user.SetTimeOff(&normalized); err != nil {
		return nil, model.NewAppError("SetTimeOff", "api.marshal_error", nil, "", http.StatusInternalServerError).Wrap(err)
	}
	if _, appErr := a.UpdateUser(rctx, user, true); appErr != nil {
		return nil, appErr
	}
	return &normalized, nil
}

// validateTimeOffBackup returns the same error whether the backup doesn't exist, can't be seen by
// the caller, is deactivated, or is a bot, so the API can't be used to learn about other users.
func (a *App) validateTimeOffBackup(rctx request.CTX, callerID, userID, backupID string) *model.AppError {
	if backupID == "" {
		return nil
	}
	if !model.IsValidId(backupID) {
		return model.NewAppError("SetTimeOff", "api.user.time_off.backup_invalid.app_error", nil, "", http.StatusBadRequest)
	}
	if backupID == userID {
		return model.NewAppError("SetTimeOff", "api.user.time_off.backup_is_self.app_error", nil, "", http.StatusBadRequest)
	}

	unavailable := func(cause string) *model.AppError {
		rctx.Logger().Debug("Time off backup is unavailable",
			mlog.String("caller_id", callerID), mlog.String("user_id", userID), mlog.String("backup_user_id", backupID), mlog.String("cause", cause))
		return model.NewAppError("SetTimeOff", "api.user.time_off.backup_unavailable.app_error", nil, "", http.StatusBadRequest)
	}

	backup, appErr := a.GetUser(backupID)
	if appErr != nil {
		if appErr.StatusCode == http.StatusNotFound {
			return unavailable("not_found")
		}
		return appErr
	}
	canSee, appErr := a.UserCanSeeOtherUser(rctx, callerID, backupID)
	if appErr != nil {
		return appErr
	}
	switch {
	case !canSee:
		return unavailable("not_visible")
	case backup.DeleteAt != 0:
		return unavailable("deactivated")
	case backup.IsBot:
		return unavailable("bot")
	}
	return nil
}

// RemoveTimeOff clears userID's time-off window. It succeeds without writing when none is set.
func (a *App) RemoveTimeOff(rctx request.CTX, userID string) *model.AppError {
	user, appErr := a.GetUser(userID)
	if appErr != nil {
		return appErr
	}
	if _, ok := user.Props[model.UserPropsKeyTimeOff]; !ok {
		return nil
	}
	user.ClearTimeOff()
	_, appErr = a.UpdateUser(rctx, user, true)
	return appErr
}
