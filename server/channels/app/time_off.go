// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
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

	if timeOff.BackupUserId != "" {
		if appErr := a.validateTimeOffBackup(userID, timeOff.BackupUserId); appErr != nil {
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

func (a *App) validateTimeOffBackup(userID, backupUserID string) *model.AppError {
	if backupUserID == userID {
		return model.NewAppError("SetTimeOff", "app.time_off.backup_user_self.app_error", nil, "", http.StatusBadRequest)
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
