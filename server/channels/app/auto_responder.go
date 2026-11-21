// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
	"net/http"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/shared/i18n"
	"github.com/mattermost/mattermost/server/public/shared/mlog"
	"github.com/mattermost/mattermost/server/public/shared/request"
)

// check if there is any auto_response type post in channel by the user in a calendar day in loc
func (a *App) checkIfRespondedToday(createdAt int64, channelId, userId string, loc *time.Location) (bool, error) {
	y, m, d := model.GetTimeForMillis(createdAt).In(loc).Date()
	since := model.GetMillisForTime(time.Date(y, m, d, 0, 0, 0, 0, loc))
	return a.Srv().Store().Post().HasAutoResponsePostByUserSince(
		model.GetPostsSinceOptions{ChannelId: channelId, Time: since},
		userId,
	)
}

func (a *App) SendAutoResponseIfNecessary(rctx request.CTX, channel *model.Channel, sender *model.User, post *model.Post) (bool, *model.AppError) {
	if channel.Type != model.ChannelTypeDirect {
		return false, nil
	}

	if sender.IsBot {
		return false, nil
	}

	receiverId := channel.GetOtherUserIdForDM(sender.Id)
	if receiverId == "" {
		// User direct messaged themself, let them test their auto-responder.
		receiverId = sender.Id
	}

	receiver, aErr := a.GetUser(receiverId)
	if aErr != nil {
		return false, aErr
	}

	// Time off is checked on the receiver's own calendar date, and while it is active its reply
	// replaces the experimental auto-responder message.
	if timeOff := receiver.GetTimeOff(); timeOff != nil && receiver.DeleteAt == 0 {
		loc := model.TimeOffLocation(receiver.Timezone)
		today := model.GetTimeForMillis(post.CreateAt).In(loc).Format("2006-01-02")
		if timeOff.IsActiveOn(today) {
			if post.IsSystemMessage() {
				return false, nil
			}
			// Webhook and slash-command posts carry a human author, so sender.IsBot misses them.
			if post.GetProp(model.PostPropsFromWebhook) == "true" {
				return false, nil
			}
			autoResponded, err := a.checkIfRespondedToday(post.CreateAt, post.ChannelId, receiverId, loc)
			if err != nil {
				return false, model.NewAppError("SendAutoResponseIfNecessary", "app.user.send_auto_response.app_error", nil, "", http.StatusInternalServerError).Wrap(err)
			}
			if autoResponded {
				return false, nil
			}
			message := a.timeOffAutoResponseMessage(rctx, sender, receiver, timeOff, today)
			return a.createAutoResponsePost(rctx, channel, receiver, post, message)
		}
	}

	autoResponded, err := a.checkIfRespondedToday(post.CreateAt, post.ChannelId, receiverId, time.UTC)
	if err != nil {
		return false, model.NewAppError("SendAutoResponseIfNecessary", "app.user.send_auto_response.app_error", nil, "", http.StatusInternalServerError).Wrap(err)
	}
	if autoResponded {
		return false, nil
	}

	return a.SendAutoResponse(rctx, channel, receiver, post)
}

func (a *App) SendAutoResponse(rctx request.CTX, channel *model.Channel, receiver *model.User, post *model.Post) (bool, *model.AppError) {
	if receiver == nil || receiver.NotifyProps == nil {
		return false, nil
	}

	active := receiver.NotifyProps[model.AutoResponderActiveNotifyProp] == "true"
	message := receiver.NotifyProps[model.AutoResponderMessageNotifyProp]

	if !active || message == "" {
		return false, nil
	}

	return a.createAutoResponsePost(rctx, channel, receiver, post, message)
}

func (a *App) createAutoResponsePost(rctx request.CTX, channel *model.Channel, receiver *model.User, post *model.Post, message string) (bool, *model.AppError) {
	rootID := post.Id
	if post.RootId != "" {
		rootID = post.RootId
	}

	autoResponderPost := &model.Post{
		ChannelId: channel.Id,
		Message:   message,
		RootId:    rootID,
		Type:      model.PostTypeAutoResponder,
		UserId:    receiver.Id,
	}

	if _, _, err := a.CreatePost(rctx, autoResponderPost, channel, model.CreatePostFlags{}); err != nil {
		return false, err
	}

	return true, nil
}

func (a *App) timeOffAutoResponseMessage(rctx request.CTX, sender, receiver *model.User, timeOff *model.TimeOff, today string) string {
	T := i18n.GetUserTranslations(receiver.Locale)
	endDate := model.FormatTimeOffDate(timeOff.EndDate, today)
	if backup := a.timeOffBackupForReply(rctx, sender, receiver, timeOff.BackupUserId); backup != nil {
		return T("app.user.time_off_auto_response.message_with_backup", map[string]any{"EndDate": endDate, "BackupUsername": backup.Username})
	}
	return T("app.user.time_off_auto_response.message", map[string]any{"EndDate": endDate})
}

// timeOffBackupForReply returns the backup to name in a time-off reply, or nil when none is set,
// they are no longer active, or the sender can't see them, so the reply never reveals a username.
func (a *App) timeOffBackupForReply(rctx request.CTX, sender, receiver *model.User, backupID string) *model.User {
	if backupID == "" || backupID == receiver.Id {
		return nil
	}
	backup, appErr := a.GetUser(backupID)
	if appErr != nil {
		if appErr.StatusCode != http.StatusNotFound {
			rctx.Logger().Warn("Failed to get the time off backup for an automatic reply",
				mlog.String("user_id", receiver.Id), mlog.String("backup_user_id", backupID), mlog.Err(appErr))
		}
		return nil
	}
	if backup.DeleteAt != 0 || backup.IsBot {
		return nil
	}
	canSee, appErr := a.UserCanSeeOtherUser(rctx, sender.Id, backup.Id)
	if appErr != nil {
		rctx.Logger().Warn("Failed to check whether the sender can see the time off backup",
			mlog.String("user_id", receiver.Id), mlog.String("backup_user_id", backupID), mlog.Err(appErr))
		return nil
	}
	if !canSee {
		return nil
	}
	return backup
}

func (a *App) SetAutoResponderStatus(rctx request.CTX, user *model.User, oldNotifyProps model.StringMap) {
	active := user.NotifyProps[model.AutoResponderActiveNotifyProp] == "true"
	oldActive := oldNotifyProps[model.AutoResponderActiveNotifyProp] == "true"

	autoResponderEnabled := !oldActive && active
	autoResponderDisabled := oldActive && !active

	if autoResponderEnabled {
		a.SetStatusOutOfOffice(user.Id)
	} else if autoResponderDisabled {
		a.SetStatusOnline(user.Id, true)
	}
}

func (a *App) DisableAutoResponder(rctx request.CTX, userID string, asAdmin bool) *model.AppError {
	user, err := a.GetUser(userID)
	if err != nil {
		return err
	}

	active := user.NotifyProps[model.AutoResponderActiveNotifyProp] == "true"

	if active {
		patch := &model.UserPatch{}
		patch.NotifyProps = user.NotifyProps
		patch.NotifyProps[model.AutoResponderActiveNotifyProp] = "false"

		_, err := a.PatchUser(rctx, userID, patch, asAdmin)
		if err != nil {
			return err
		}
	}

	return nil
}
