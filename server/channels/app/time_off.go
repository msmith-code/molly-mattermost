// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
	"maps"
	"net/http"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/shared/request"
)

// SetTimeOff replaces the user's time-off window. The window must already have
// passed TimeOff.IsValid; this checks the parts that need the database.
func (a *App) SetTimeOff(rctx request.CTX, userID string, timeOff *model.TimeOff) (*model.TimeOff, *model.AppError) {
	user, appErr := a.GetUser(userID)
	if appErr != nil {
		return nil, appErr
	}

	if user.IsBot {
		return nil, model.NewAppError("SetTimeOff", "app.time_off.target_bot.app_error", nil, "", http.StatusBadRequest)
	}

	if timeOff.BackupUserId != "" {
		if appErr := a.validateTimeOffBackup(rctx, userID, timeOff.BackupUserId); appErr != nil {
			return nil, appErr
		}
	}

	if err := user.SetTimeOff(timeOff); err != nil {
		return nil, model.NewAppError("SetTimeOff", "app.time_off.save.app_error", nil, "", http.StatusInternalServerError).Wrap(err)
	}

	if _, appErr := a.UpdateUser(rctx, user, true); appErr != nil {
		return nil, appErr
	}

	return timeOff, nil
}

// validateTimeOffBackup answers "not found" for anyone the caller can't see, so
// its errors never reveal whether a hidden user exists, is deactivated, or is a bot.
func (a *App) validateTimeOffBackup(rctx request.CTX, userID, backupUserID string) *model.AppError {
	if backupUserID == userID {
		return model.NewAppError("SetTimeOff", "app.time_off.backup_user_self.app_error", nil, "", http.StatusBadRequest)
	}

	canSee, appErr := a.UserCanSeeOtherUser(rctx, rctx.Session().UserId, backupUserID)
	if appErr != nil {
		return appErr
	}
	if !canSee {
		return model.NewAppError("SetTimeOff", "app.time_off.backup_user_not_found.app_error", nil, "backup_user_id="+backupUserID, http.StatusBadRequest)
	}

	backup, appErr := a.GetUser(backupUserID)
	if appErr != nil {
		if appErr.StatusCode == http.StatusNotFound {
			return model.NewAppError("SetTimeOff", "app.time_off.backup_user_not_found.app_error", nil, "backup_user_id="+backupUserID, http.StatusBadRequest)
		}
		return appErr
	}

	if backup.DeleteAt != 0 {
		return model.NewAppError("SetTimeOff", "app.time_off.backup_user_inactive.app_error", nil, "backup_user_id="+backupUserID, http.StatusBadRequest)
	}

	if backup.IsBot {
		return model.NewAppError("SetTimeOff", "app.time_off.backup_user_bot.app_error", nil, "backup_user_id="+backupUserID, http.StatusBadRequest)
	}

	return nil
}

// RemoveTimeOff clears the user's time-off window. Clearing when nothing is set
// succeeds without writing, so UpdateAt doesn't change.
func (a *App) RemoveTimeOff(rctx request.CTX, userID string) *model.AppError {
	user, appErr := a.GetUser(userID)
	if appErr != nil {
		return appErr
	}

	if _, exists := user.Props[model.UserPropsKeyTimeOff]; !exists {
		return nil
	}

	user.ClearTimeOff()
	if _, appErr := a.UpdateUser(rctx, user, true); appErr != nil {
		return appErr
	}

	return nil
}

// keepStoredTimeOff leaves props.timeOff to SetTimeOff and RemoveTimeOff, which
// validate the window. Generic user updates replace props wholesale, and clients
// send back cached copies of the user, so they keep the stored value. The
// incoming map belongs to the caller, whose audit record is written after the
// update, so it is copied rather than edited.
func keepStoredTimeOff(storedProps model.StringMap, user *model.User) {
	user.Props = maps.Clone(user.Props)

	timeOff, exists := storedProps[model.UserPropsKeyTimeOff]
	if !exists {
		delete(user.Props, model.UserPropsKeyTimeOff)
		return
	}

	user.MakeNonNil()
	user.Props[model.UserPropsKeyTimeOff] = timeOff
}
