// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package api4

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/shared/mlog"
)

func (api *API) InitTimeOff() {
	api.BaseRoutes.User.Handle("/time_off", api.APISessionRequired(setUserTimeOff)).Methods(http.MethodPut)
	api.BaseRoutes.User.Handle("/time_off", api.APISessionRequired(removeUserTimeOff)).Methods(http.MethodDelete)
}

func setUserTimeOff(c *Context, w http.ResponseWriter, r *http.Request) {
	c.RequireUserId()
	if c.Err != nil {
		return
	}

	auditRec := c.MakeAuditRecord(model.AuditEventSetUserTimeOff, model.AuditStatusFail)
	model.AddEventParameterToAuditRec(auditRec, "user_id", c.Params.UserId)
	defer c.LogAuditRec(auditRec)

	if !c.App.SessionHasPermissionToUser(*c.AppContext.Session(), c.Params.UserId) {
		c.SetPermissionError(model.PermissionEditOtherUsers)
		return
	}

	var timeOff model.TimeOff
	if jsonErr := json.NewDecoder(r.Body).Decode(&timeOff); jsonErr != nil {
		c.SetInvalidParamWithErr("time_off", jsonErr)
		return
	}

	timeOff.PreSave()
	model.AddEventParameterAuditableToAuditRec(auditRec, "time_off", &timeOff)
	if appErr := timeOff.IsValid(time.Now()); appErr != nil {
		c.Err = appErr
		return
	}

	if !addTimeOffPriorState(c, auditRec) {
		return
	}

	saved, appErr := c.App.SetTimeOff(c.AppContext, c.Params.UserId, &timeOff)
	if appErr != nil {
		c.Err = appErr
		return
	}

	auditRec.AddEventResultState(saved)
	auditRec.AddEventObjectType("time_off")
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
	model.AddEventParameterToAuditRec(auditRec, "user_id", c.Params.UserId)
	defer c.LogAuditRec(auditRec)

	if !c.App.SessionHasPermissionToUser(*c.AppContext.Session(), c.Params.UserId) {
		c.SetPermissionError(model.PermissionEditOtherUsers)
		return
	}

	if !addTimeOffPriorState(c, auditRec) {
		return
	}

	if appErr := c.App.RemoveTimeOff(c.AppContext, c.Params.UserId); appErr != nil {
		c.Err = appErr
		return
	}

	auditRec.AddEventObjectType("time_off")
	auditRec.Success()
	ReturnStatusOK(w)
}

// addTimeOffPriorState records the window being replaced or cleared, if any. It
// returns false, with c.Err set, when the user can't be loaded.
func addTimeOffPriorState(c *Context, auditRec *model.AuditRecord) bool {
	user, appErr := c.App.GetUser(c.Params.UserId)
	if appErr != nil {
		c.Err = appErr
		return false
	}

	if timeOff := user.GetTimeOff(); timeOff != nil {
		auditRec.AddEventPriorState(timeOff)
	}
	return true
}
