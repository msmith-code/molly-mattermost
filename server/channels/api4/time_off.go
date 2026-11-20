// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package api4

import (
	"encoding/json"
	"net/http"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/shared/mlog"
)

// The routes don't use BaseRoutes.User, whose id pattern would turn a malformed id into a 404;
// RequireUserId answers it with 400 instead.
func (api *API) InitTimeOff() {
	api.BaseRoutes.Users.Handle("/{user_id}/time_off", api.APISessionRequired(setUserTimeOff)).Methods(http.MethodPut)
	api.BaseRoutes.Users.Handle("/{user_id}/time_off", api.APISessionRequired(removeUserTimeOff)).Methods(http.MethodDelete)
}

// checkTimeOffTarget returns false and sets c.Err when the caller may not change the target's time off.
// Callers who could edit other users anyway learn that a missing target doesn't exist (404);
// everyone else gets 403 for it, so the API doesn't reveal which user ids exist.
func checkTimeOffTarget(c *Context) bool {
	session := *c.AppContext.Session()
	if c.Params.UserId != session.UserId &&
		(c.App.SessionHasPermissionTo(session, model.PermissionEditOtherUsers) || c.App.SessionHasPermissionTo(session, model.PermissionManageSystem)) {
		if _, appErr := c.App.GetUser(c.Params.UserId); appErr != nil {
			c.Err = appErr
			return false
		}
	}

	if !c.App.SessionHasPermissionToUser(session, c.Params.UserId) {
		c.SetPermissionError(model.PermissionEditOtherUsers)
		return false
	}
	return true
}

func setUserTimeOff(c *Context, w http.ResponseWriter, r *http.Request) {
	c.RequireUserId()
	if c.Err != nil {
		return
	}

	auditRec := c.MakeAuditRecord(model.AuditEventSetUserTimeOff, model.AuditStatusFail)
	defer c.LogAuditRec(auditRec)
	model.AddEventParameterToAuditRec(auditRec, "user_id", c.Params.UserId)

	if !checkTimeOffTarget(c) {
		return
	}

	var timeOff model.TimeOff
	if err := json.NewDecoder(r.Body).Decode(&timeOff); err != nil {
		c.Err = model.NewAppError("setUserTimeOff", "api.user.time_off.invalid_body.app_error", nil, "", http.StatusBadRequest).Wrap(err)
		return
	}

	saved, appErr := c.App.SetTimeOff(c.AppContext, c.AppContext.Session().UserId, c.Params.UserId, &timeOff)
	if appErr != nil {
		c.Err = appErr
		return
	}

	auditRec.Success()
	if err := json.NewEncoder(w).Encode(saved); err != nil {
		c.Logger.Warn("Error while writing response", mlog.Err(err))
	}
}

func removeUserTimeOff(c *Context, w http.ResponseWriter, r *http.Request) {
	c.RequireUserId()
	if c.Err != nil {
		return
	}

	auditRec := c.MakeAuditRecord(model.AuditEventRemoveUserTimeOff, model.AuditStatusFail)
	defer c.LogAuditRec(auditRec)
	model.AddEventParameterToAuditRec(auditRec, "user_id", c.Params.UserId)

	if !checkTimeOffTarget(c) {
		return
	}

	if appErr := c.App.RemoveTimeOff(c.AppContext, c.Params.UserId); appErr != nil {
		c.Err = appErr
		return
	}

	auditRec.Success()
	ReturnStatusOK(w)
}

// keepStoredTimeOff makes props.timeOff server-owned on the generic user update and patch paths:
// whatever value the client sent, or its absence, is replaced by ouser's stored value.
func keepStoredTimeOff(props model.StringMap, ouser *model.User) model.StringMap {
	stored, ok := ouser.Props[model.UserPropsKeyTimeOff]
	if !ok {
		delete(props, model.UserPropsKeyTimeOff)
		return props
	}
	if props == nil {
		props = model.StringMap{}
	}
	props[model.UserPropsKeyTimeOff] = stored
	return props
}
