// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
	"net/http"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/shared/request"
)

// RMFB-1 stubs: the signatures are final, the bodies are not implemented yet.

// SetTimeOff validates and saves userID's time-off window on behalf of callerID,
// whose visibility decides whether the backup user can be used.
func (a *App) SetTimeOff(rctx request.CTX, callerID, userID string, timeOff *model.TimeOff) (*model.TimeOff, *model.AppError) {
	return nil, model.NewAppError("SetTimeOff", "api.user.time_off.not_implemented.app_error", nil, "", http.StatusNotImplemented)
}

// RemoveTimeOff clears userID's time-off window. It succeeds when none is set.
func (a *App) RemoveTimeOff(rctx request.CTX, userID string) *model.AppError {
	return model.NewAppError("RemoveTimeOff", "api.user.time_off.not_implemented.app_error", nil, "", http.StatusNotImplemented)
}
