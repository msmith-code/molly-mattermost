// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package app

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/model"
)

func TestSetAutoResponderStatus(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t)

	user := th.CreateUser(t)
	defer func() {
		err := th.App.PermanentDeleteUser(th.Context, user)
		require.Nil(t, err)
	}()

	th.App.SetStatusOnline(user.Id, true)

	patch := &model.UserPatch{}
	patch.NotifyProps = make(map[string]string)
	patch.NotifyProps["auto_responder_active"] = "true"
	patch.NotifyProps["auto_responder_message"] = "Hello, I'm unavailable today."

	userUpdated1, _ := th.App.PatchUser(th.Context, user.Id, patch, true)

	// autoResponder is enabled, status should be OOO
	th.App.SetAutoResponderStatus(th.Context, userUpdated1, user.NotifyProps)

	status, err := th.App.GetStatus(userUpdated1.Id)
	require.Nil(t, err)
	assert.Equal(t, model.StatusOutOfOffice, status.Status)

	patch2 := &model.UserPatch{}
	patch2.NotifyProps = make(map[string]string)
	patch2.NotifyProps["auto_responder_active"] = "false"
	patch2.NotifyProps["auto_responder_message"] = "Hello, I'm unavailable today."

	userUpdated2, _ := th.App.PatchUser(th.Context, user.Id, patch2, true)

	// autoResponder is disabled, status should be ONLINE
	th.App.SetAutoResponderStatus(th.Context, userUpdated2, userUpdated1.NotifyProps)

	status, err = th.App.GetStatus(userUpdated2.Id)
	require.Nil(t, err)
	assert.Equal(t, model.StatusOnline, status.Status)
}

func TestDisableAutoResponder(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t)

	user := th.CreateUser(t)
	defer func() {
		err := th.App.PermanentDeleteUser(th.Context, user)
		require.Nil(t, err)
	}()

	th.App.SetStatusOnline(user.Id, true)

	patch := &model.UserPatch{}
	patch.NotifyProps = make(map[string]string)
	patch.NotifyProps["auto_responder_active"] = "true"
	patch.NotifyProps["auto_responder_message"] = "Hello, I'm unavailable today."

	user, appErr := th.App.PatchUser(th.Context, user.Id, patch, true)
	require.Nil(t, appErr)

	err := th.App.DisableAutoResponder(th.Context, user.Id, true)
	require.Nil(t, err)

	userUpdated1, err := th.App.GetUser(user.Id)
	require.Nil(t, err)
	assert.Equal(t, userUpdated1.NotifyProps["auto_responder_active"], "false")

	err = th.App.DisableAutoResponder(th.Context, user.Id, true)
	require.Nil(t, err)
	userUpdated2, err := th.App.GetUser(user.Id)

	require.Nil(t, err)
	assert.Equal(t, userUpdated2.NotifyProps["auto_responder_active"], "false")
}

func TestSendAutoResponseIfNecessary(t *testing.T) {
	mainHelper.Parallel(t)
	t.Run("should send auto response when enabled", func(t *testing.T) {
		th := Setup(t).InitBasic(t)

		receiver := th.CreateUser(t)

		patch := &model.UserPatch{
			NotifyProps: map[string]string{
				"auto_responder_active":  "true",
				"auto_responder_message": "Hello, I'm unavailable today.",
			},
		}
		receiver, err := th.App.PatchUser(th.Context, receiver.Id, patch, true)
		require.Nil(t, err)

		channel := th.CreateDmChannel(t, receiver)

		savedPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
			ChannelId: channel.Id,
			Message:   NewTestId(),
			UserId:    th.BasicUser.Id,
		},
			th.BasicChannel,
			model.CreatePostFlags{SetOnline: true})

		sent, err := th.App.SendAutoResponseIfNecessary(th.Context, channel, th.BasicUser, savedPost)

		assert.Nil(t, err)
		assert.True(t, sent)
	})

	t.Run("should not send auto response when disabled", func(t *testing.T) {
		th := Setup(t).InitBasic(t)

		receiver := th.CreateUser(t)

		patch := &model.UserPatch{
			NotifyProps: map[string]string{
				"auto_responder_active":  "false",
				"auto_responder_message": "Hello, I'm unavailable today.",
			},
		}
		receiver, err := th.App.PatchUser(th.Context, receiver.Id, patch, true)
		require.Nil(t, err)

		channel := th.CreateDmChannel(t, receiver)

		savedPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
			ChannelId: channel.Id,
			Message:   NewTestId(),
			UserId:    th.BasicUser.Id,
		},
			th.BasicChannel,
			model.CreatePostFlags{SetOnline: true})

		sent, err := th.App.SendAutoResponseIfNecessary(th.Context, channel, th.BasicUser, savedPost)

		assert.Nil(t, err)
		assert.False(t, sent)
	})

	t.Run("should not send auto response for non-DM channel", func(t *testing.T) {
		th := Setup(t).InitBasic(t)

		savedPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
			ChannelId: th.BasicChannel.Id,
			Message:   NewTestId(),
			UserId:    th.BasicUser.Id,
		},
			th.BasicChannel,
			model.CreatePostFlags{SetOnline: true})

		sent, err := th.App.SendAutoResponseIfNecessary(th.Context, th.BasicChannel, th.BasicUser, savedPost)

		assert.Nil(t, err)
		assert.False(t, sent)
	})

	t.Run("should not send auto response for bot", func(t *testing.T) {
		th := Setup(t).InitBasic(t)

		receiver := th.CreateUser(t)

		patch := &model.UserPatch{
			NotifyProps: map[string]string{
				"auto_responder_active":  "true",
				"auto_responder_message": "Hello, I'm unavailable today.",
			},
		}
		receiver, err := th.App.PatchUser(th.Context, receiver.Id, patch, true)
		require.Nil(t, err)

		channel := th.CreateDmChannel(t, receiver)

		bot, err := th.App.CreateBot(th.Context, &model.Bot{
			Username:    "botusername",
			Description: "bot",
			OwnerId:     th.BasicUser.Id,
		})
		assert.Nil(t, err)

		botUser, err := th.App.GetUser(bot.UserId)
		assert.Nil(t, err)

		savedPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
			ChannelId: channel.Id,
			Message:   NewTestId(),
			UserId:    botUser.Id,
		},
			th.BasicChannel,
			model.CreatePostFlags{SetOnline: true})

		sent, err := th.App.SendAutoResponseIfNecessary(th.Context, channel, botUser, savedPost)

		assert.Nil(t, err)
		assert.False(t, sent)
	})

	t.Run("should send auto response in dm channel if not already sent today", func(t *testing.T) {
		th := Setup(t).InitBasic(t)

		receiver := th.CreateUser(t)

		patch := &model.UserPatch{
			NotifyProps: map[string]string{
				"auto_responder_active":  "true",
				"auto_responder_message": "Hello, I'm unavailable today.",
			},
		}
		receiver, err := th.App.PatchUser(th.Context, receiver.Id, patch, true)
		require.Nil(t, err)

		channel := th.CreateDmChannel(t, receiver)

		// Clean up all posts from this user.
		// There are some dummy messages like "user joined team" etc.
		// which needs to be cleaned up.
		require.NoError(t, th.GetSqlStore().Post().PermanentDeleteByUser(th.Context, th.BasicUser.Id))

		savedPost, _, err := th.App.CreatePost(th.Context, &model.Post{
			ChannelId: channel.Id,
			Message:   patch.NotifyProps["auto_responder_message"],
			UserId:    receiver.Id,
			CreateAt:  model.GetMillisForTime(time.Now().Add(-48 * time.Hour)),
			Type:      model.PostTypeAutoResponder,
		},
			th.BasicChannel,
			model.CreatePostFlags{SetOnline: true})
		require.Nil(t, err)
		savedPost.CreateAt = model.GetMillisForTime(time.Now())

		sent, err := th.App.SendAutoResponseIfNecessary(th.Context, channel, th.BasicUser, savedPost)

		require.Nil(t, err)
		assert.True(t, sent)
	})
}

func TestSendAutoResponseSuccess(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	user := th.CreateUser(t)
	defer func() {
		err := th.App.PermanentDeleteUser(th.Context, user)
		require.Nil(t, err)
	}()

	patch := &model.UserPatch{}
	patch.NotifyProps = make(map[string]string)
	patch.NotifyProps["auto_responder_active"] = "true"
	patch.NotifyProps["auto_responder_message"] = "Hello, I'm unavailable today."

	userUpdated1, err := th.App.PatchUser(th.Context, user.Id, patch, true)
	require.Nil(t, err)

	savedPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
		ChannelId: th.BasicChannel.Id,
		Message:   "zz" + model.NewId() + "a",
		UserId:    th.BasicUser.Id,
	},
		th.BasicChannel,
		model.CreatePostFlags{SetOnline: true})

	sent, err := th.App.SendAutoResponse(th.Context, th.BasicChannel, userUpdated1, savedPost)

	assert.Nil(t, err)
	assert.True(t, sent)

	list, err := th.App.GetPosts(th.Context, th.BasicChannel.Id, 0, 1)
	require.Nil(t, err)

	autoResponderPostFound := false
	for _, post := range list.Posts {
		if post.Type == model.PostTypeAutoResponder {
			autoResponderPostFound = true
			assert.Equal(t, savedPost.Id, post.RootId)
		}
	}
	assert.True(t, autoResponderPostFound)
}

func TestSendAutoResponseSuccessOnThread(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	user := th.CreateUser(t)
	defer func() {
		err := th.App.PermanentDeleteUser(th.Context, user)
		require.Nil(t, err)
	}()

	patch := &model.UserPatch{}
	patch.NotifyProps = make(map[string]string)
	patch.NotifyProps["auto_responder_active"] = "true"
	patch.NotifyProps["auto_responder_message"] = "Hello, I'm unavailable today."

	userUpdated1, err := th.App.PatchUser(th.Context, user.Id, patch, true)
	require.Nil(t, err)

	parentPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
		ChannelId: th.BasicChannel.Id,
		Message:   "zz" + model.NewId() + "a",
		UserId:    th.BasicUser.Id,
	},
		th.BasicChannel,
		model.CreatePostFlags{SetOnline: true})

	savedPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
		ChannelId: th.BasicChannel.Id,
		Message:   "zz" + model.NewId() + "a",
		UserId:    th.BasicUser.Id,
		RootId:    parentPost.Id,
	},
		th.BasicChannel,
		model.CreatePostFlags{SetOnline: true})

	sent, err := th.App.SendAutoResponse(th.Context, th.BasicChannel, userUpdated1, savedPost)

	assert.Nil(t, err)
	assert.True(t, sent)

	list, err := th.App.GetPosts(th.Context, th.BasicChannel.Id, 0, 1)
	require.Nil(t, err)

	autoResponderPostFound := false
	for _, post := range list.Posts {
		if post.Type == model.PostTypeAutoResponder {
			autoResponderPostFound = true
			assert.Equal(t, savedPost.RootId, post.RootId)
		}
	}
	assert.True(t, autoResponderPostFound)
}

func TestSendAutoResponseFailure(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	user := th.CreateUser(t)
	defer func() {
		err := th.App.PermanentDeleteUser(th.Context, user)
		require.Nil(t, err)
	}()

	patch := &model.UserPatch{}
	patch.NotifyProps = make(map[string]string)
	patch.NotifyProps["auto_responder_active"] = "false"
	patch.NotifyProps["auto_responder_message"] = "Hello, I'm unavailable today."

	userUpdated1, err := th.App.PatchUser(th.Context, user.Id, patch, true)
	require.Nil(t, err)

	savedPost, _, _ := th.App.CreatePost(th.Context, &model.Post{
		ChannelId: th.BasicChannel.Id,
		Message:   "zz" + model.NewId() + "a",
		UserId:    th.BasicUser.Id,
	},
		th.BasicChannel,
		model.CreatePostFlags{SetOnline: true})

	sent, err := th.App.SendAutoResponse(th.Context, th.BasicChannel, userUpdated1, savedPost)

	assert.Nil(t, err)
	assert.False(t, sent)

	if list, err := th.App.GetPosts(th.Context, th.BasicChannel.Id, 0, 1); err != nil {
		require.Nil(t, err)
	} else {
		autoResponderPostFound := false
		for _, post := range list.Posts {
			if post.Type == model.PostTypeAutoResponder {
				autoResponderPostFound = true
			}
		}
		assert.False(t, autoResponderPostFound)
	}
}

func timeOffWindowJSON(start, end, backupID string) string {
	return `{"start_date":"` + start + `","end_date":"` + end + `","backup_user_id":"` + backupID + `","note":""}`
}

func timeOffTestMillis(tb testing.TB, rfc3339 string) int64 {
	tb.Helper()
	instant, err := time.Parse(time.RFC3339, rfc3339)
	require.NoError(tb, err)
	return model.GetMillisForTime(instant)
}

// createTimeOffUser creates a member of the basic team with the given timezone (nil keeps the
// default, which resolves to UTC) and raw props.timeOff ("" for none).
func createTimeOffUser(tb testing.TB, th *TestHelper, timezone model.StringMap, rawTimeOff string) *model.User {
	tb.Helper()
	user := th.CreateUser(tb)
	th.LinkUserToTeam(tb, user, th.BasicTeam)
	if timezone != nil {
		user.Timezone = timezone
		_, appErr := th.App.UpdateUser(th.Context, user, false)
		require.Nil(tb, appErr)
	}
	if rawTimeOff != "" {
		seedTimeOffProp(tb, th, user.Id, rawTimeOff)
	}
	user, appErr := th.App.GetUser(user.Id)
	require.Nil(tb, appErr)
	return user
}

func directChannelBetween(tb testing.TB, th *TestHelper, userID, otherUserID string) *model.Channel {
	tb.Helper()
	channel, appErr := th.App.GetOrCreateDirectChannel(th.Context, userID, otherUserID)
	require.Nil(tb, appErr)
	return channel
}

// saveTimeOffTestPost saves a post through the store, so CreatePost's own asynchronous
// auto-reply never races the direct call under test.
func saveTimeOffTestPost(tb testing.TB, th *TestHelper, channelID, userID string, createAt int64, postType, rootID string) *model.Post {
	tb.Helper()
	post, err := th.App.Srv().Store().Post().Save(th.Context, &model.Post{
		ChannelId: channelID,
		UserId:    userID,
		Message:   "are you around? " + model.NewId(),
		CreateAt:  createAt,
		Type:      postType,
		RootId:    rootID,
	})
	require.NoError(tb, err)
	return post
}

// autoResponderPostsIn uses assert rather than require so it can run inside Eventually and Never.
func autoResponderPostsIn(tb testing.TB, th *TestHelper, channelID string) []*model.Post {
	list, appErr := th.App.GetPosts(th.Context, channelID, 0, 200)
	if !assert.Nil(tb, appErr) {
		return nil
	}
	var replies []*model.Post
	for _, id := range list.Order {
		if post := list.Posts[id]; post.Type == model.PostTypeAutoResponder {
			replies = append(replies, post)
		}
	}
	return replies
}

func sendTimeOffTrigger(tb testing.TB, th *TestHelper, channel *model.Channel, sender *model.User, createAt int64) (bool, *model.Post) {
	tb.Helper()
	post := saveTimeOffTestPost(tb, th, channel.Id, sender.Id, createAt, "", "")
	sent, appErr := th.App.SendAutoResponseIfNecessary(th.Context, channel, sender, post)
	require.Nil(tb, appErr)
	return sent, post
}

func TestSendTimeOffAutoResponse(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)
	th.App.UpdateConfig(func(cfg *model.Config) { *cfg.ServiceSettings.EnableBotAccountCreation = true })

	sender := th.BasicUser
	at := timeOffTestMillis(t, "2026-12-22T12:00:00Z")
	window := timeOffWindowJSON("2026-12-21", "2026-12-28", "")

	t.Run("sends the reply as the recipient, threaded, without backup", func(t *testing.T) {
		receiver := createTimeOffUser(t, th, nil, window)
		channel := directChannelBetween(t, th, sender.Id, receiver.Id)

		sent, post := sendTimeOffTrigger(t, th, channel, sender, at)

		assert.True(t, sent)
		replies := autoResponderPostsIn(t, th, channel.Id)
		require.Len(t, replies, 1)
		assert.Equal(t, "I'm out of office until Mon, Dec 28.", replies[0].Message)
		assert.Equal(t, receiver.Id, replies[0].UserId)
		assert.Equal(t, post.Id, replies[0].RootId)
		assert.Equal(t, channel.Id, replies[0].ChannelId)
		assert.Equal(t, model.PostTypeAutoResponder, replies[0].Type)
	})

	t.Run("threads under the root when the message is a thread reply", func(t *testing.T) {
		receiver := createTimeOffUser(t, th, nil, window)
		channel := directChannelBetween(t, th, sender.Id, receiver.Id)
		root := saveTimeOffTestPost(t, th, channel.Id, receiver.Id, at-60000, "", "")
		threadReply := saveTimeOffTestPost(t, th, channel.Id, sender.Id, at, "", root.Id)

		sent, appErr := th.App.SendAutoResponseIfNecessary(th.Context, channel, sender, threadReply)
		require.Nil(t, appErr)

		assert.True(t, sent)
		replies := autoResponderPostsIn(t, th, channel.Id)
		require.Len(t, replies, 1)
		assert.Equal(t, root.Id, replies[0].RootId)
	})

	t.Run("includes an active backup", func(t *testing.T) {
		backup := createTimeOffUser(t, th, nil, "")
		receiver := createTimeOffUser(t, th, nil, timeOffWindowJSON("2026-12-21", "2026-12-28", backup.Id))
		channel := directChannelBetween(t, th, sender.Id, receiver.Id)

		sent, _ := sendTimeOffTrigger(t, th, channel, sender, at)

		assert.True(t, sent)
		replies := autoResponderPostsIn(t, th, channel.Id)
		require.Len(t, replies, 1)
		assert.Equal(t, "I'm out of office until Mon, Dec 28. For anything urgent, contact @"+backup.Username+".", replies[0].Message)
	})

	t.Run("omits a backup that is not active", func(t *testing.T) {
		deactivated := createTimeOffUser(t, th, nil, "")
		_, appErr := th.App.UpdateActive(th.Context, deactivated, false)
		require.Nil(t, appErr)
		bot := th.CreateBot(t)
		missingID := model.NewId()

		backups := map[string]func(receiverID string) string{
			"deactivated":     func(string) string { return deactivated.Id },
			"bot":             func(string) string { return bot.UserId },
			"missing":         func(string) string { return missingID },
			"the same person": func(receiverID string) string { return receiverID },
		}
		for name, backupFor := range backups {
			t.Run(name, func(t *testing.T) {
				receiver := createTimeOffUser(t, th, nil, "")
				seedTimeOffProp(t, th, receiver.Id, timeOffWindowJSON("2026-12-21", "2026-12-28", backupFor(receiver.Id)))
				receiver, appErr := th.App.GetUser(receiver.Id)
				require.Nil(t, appErr)
				channel := directChannelBetween(t, th, sender.Id, receiver.Id)

				sent, _ := sendTimeOffTrigger(t, th, channel, sender, at)

				assert.True(t, sent)
				replies := autoResponderPostsIn(t, th, channel.Id)
				require.Len(t, replies, 1)
				assert.Equal(t, "I'm out of office until Mon, Dec 28.", replies[0].Message)
			})
		}
	})

	t.Run("no reply for bot senders", func(t *testing.T) {
		receiver := createTimeOffUser(t, th, nil, window)
		bot := th.CreateBot(t)
		botUser, appErr := th.App.GetUser(bot.UserId)
		require.Nil(t, appErr)
		botChannel := directChannelBetween(t, th, botUser.Id, receiver.Id)
		userChannel := directChannelBetween(t, th, sender.Id, receiver.Id)

		botSent, _ := sendTimeOffTrigger(t, th, botChannel, botUser, at)
		userSent, _ := sendTimeOffTrigger(t, th, userChannel, sender, at)

		assert.Equal(t, []bool{false, true}, []bool{botSent, userSent})
		assert.Empty(t, autoResponderPostsIn(t, th, botChannel.Id))
	})

	t.Run("no reply for webhook posts", func(t *testing.T) {
		propsByCase := []model.StringInterface{
			{model.PostPropsFromWebhook: "true", model.PostPropsOverrideUsername: "deploy-hook"},
			nil,
		}
		got := make([]bool, len(propsByCase))
		var webhookChannel *model.Channel
		for i, props := range propsByCase {
			receiver := createTimeOffUser(t, th, nil, window)
			channel := directChannelBetween(t, th, sender.Id, receiver.Id)
			if i == 0 {
				webhookChannel = channel
			}
			post, err := th.App.Srv().Store().Post().Save(th.Context, &model.Post{
				ChannelId: channel.Id,
				UserId:    sender.Id,
				Message:   "build finished " + model.NewId(),
				CreateAt:  at,
				Props:     props,
			})
			require.NoError(t, err)
			sent, appErr := th.App.SendAutoResponseIfNecessary(th.Context, channel, sender, post)
			require.Nil(t, appErr)
			got[i] = sent
		}

		assert.Equal(t, []bool{false, true}, got)
		assert.Empty(t, autoResponderPostsIn(t, th, webhookChannel.Id))
	})

	t.Run("a self DM gets the reply", func(t *testing.T) {
		receiver := createTimeOffUser(t, th, nil, window)
		channel := directChannelBetween(t, th, receiver.Id, receiver.Id)

		sent, post := sendTimeOffTrigger(t, th, channel, receiver, at)

		assert.True(t, sent)
		replies := autoResponderPostsIn(t, th, channel.Id)
		require.Len(t, replies, 1)
		assert.Equal(t, "I'm out of office until Mon, Dec 28.", replies[0].Message)
		assert.Equal(t, post.Id, replies[0].RootId)
	})

	t.Run("no reply when the recipient is deactivated", func(t *testing.T) {
		gone := createTimeOffUser(t, th, nil, window)
		goneChannel := directChannelBetween(t, th, sender.Id, gone.Id)
		_, appErr := th.App.UpdateActive(th.Context, gone, false)
		require.Nil(t, appErr)
		active := createTimeOffUser(t, th, nil, window)
		activeChannel := directChannelBetween(t, th, sender.Id, active.Id)

		goneSent, _ := sendTimeOffTrigger(t, th, goneChannel, sender, at)
		activeSent, _ := sendTimeOffTrigger(t, th, activeChannel, sender, at)

		assert.Equal(t, []bool{false, true}, []bool{goneSent, activeSent})
	})

	t.Run("no reply when the recipient is a bot", func(t *testing.T) {
		bot := th.CreateBot(t)
		seedTimeOffProp(t, th, bot.UserId, window)
		botChannel := directChannelBetween(t, th, sender.Id, bot.UserId)
		human := createTimeOffUser(t, th, nil, window)
		humanChannel := directChannelBetween(t, th, sender.Id, human.Id)

		botSent, _ := sendTimeOffTrigger(t, th, botChannel, sender, at)
		humanSent, _ := sendTimeOffTrigger(t, th, humanChannel, sender, at)

		assert.Equal(t, []bool{false, true}, []bool{botSent, humanSent})
	})

	t.Run("active only within the window on the recipient's date", func(t *testing.T) {
		instants := []string{"2026-12-20T23:30:00Z", "2026-12-21T00:30:00Z", "2026-12-28T23:30:00Z", "2026-12-29T00:30:00Z"}
		got := make([]bool, len(instants))
		for i, instant := range instants {
			receiver := createTimeOffUser(t, th, nil, window)
			channel := directChannelBetween(t, th, sender.Id, receiver.Id)
			got[i], _ = sendTimeOffTrigger(t, th, channel, sender, timeOffTestMillis(t, instant))
		}
		assert.Equal(t, []bool{false, true, true, false}, got)
	})

	t.Run("no reply in group messages or channels", func(t *testing.T) {
		receiver := createTimeOffUser(t, th, nil, window)
		other := createTimeOffUser(t, th, nil, "")
		gm, appErr := th.App.CreateGroupChannel(th.Context, []string{sender.Id, receiver.Id, other.Id}, sender.Id)
		require.Nil(t, appErr)
		dm := directChannelBetween(t, th, sender.Id, receiver.Id)

		gmSent, _ := sendTimeOffTrigger(t, th, gm, sender, at)
		channelSent, _ := sendTimeOffTrigger(t, th, th.BasicChannel, sender, at)
		dmSent, _ := sendTimeOffTrigger(t, th, dm, sender, at)

		assert.Equal(t, []bool{false, false, true}, []bool{gmSent, channelSent, dmSent})
		assert.Empty(t, autoResponderPostsIn(t, th, gm.Id))
	})

	t.Run("no reply to system posts, including automatic replies", func(t *testing.T) {
		postTypes := []string{model.PostTypeAutoResponder, model.PostTypeSystemGeneric, model.PostTypeDefault}
		got := make([]bool, len(postTypes))
		for i, postType := range postTypes {
			receiver := createTimeOffUser(t, th, nil, window)
			channel := directChannelBetween(t, th, sender.Id, receiver.Id)
			post := saveTimeOffTestPost(t, th, channel.Id, sender.Id, at, postType, "")
			sent, appErr := th.App.SendAutoResponseIfNecessary(th.Context, channel, sender, post)
			require.Nil(t, appErr)
			got[i] = sent
		}
		assert.Equal(t, []bool{false, false, true}, got)
	})

	t.Run("replaces the experimental message only while time off is active", func(t *testing.T) {
		var messages []string
		for _, raw := range []string{window, timeOffWindowJSON("2026-12-01", "2026-12-10", "")} {
			receiver := createTimeOffUser(t, th, nil, raw)
			_, appErr := th.App.PatchUser(th.Context, receiver.Id, &model.UserPatch{NotifyProps: model.StringMap{
				model.AutoResponderActiveNotifyProp:  "true",
				model.AutoResponderMessageNotifyProp: "Gone fishing.",
			}}, true)
			require.Nil(t, appErr)
			receiver, appErr = th.App.GetUser(receiver.Id)
			require.Nil(t, appErr)
			channel := directChannelBetween(t, th, sender.Id, receiver.Id)

			sent, _ := sendTimeOffTrigger(t, th, channel, sender, at)

			require.True(t, sent)
			replies := autoResponderPostsIn(t, th, channel.Id)
			require.Len(t, replies, 1, "exactly one automatic reply")
			messages = append(messages, replies[0].Message)
		}
		assert.Equal(t, []string{"I'm out of office until Mon, Dec 28.", "Gone fishing."}, messages)
	})

	t.Run("works whether or not the experimental setting is enabled", func(t *testing.T) {
		original := *th.App.Config().TeamSettings.ExperimentalEnableAutomaticReplies
		t.Cleanup(func() {
			th.App.UpdateConfig(func(cfg *model.Config) { *cfg.TeamSettings.ExperimentalEnableAutomaticReplies = original })
		})
		var got []bool
		for _, enabled := range []bool{false, true} {
			th.App.UpdateConfig(func(cfg *model.Config) { *cfg.TeamSettings.ExperimentalEnableAutomaticReplies = enabled })
			receiver := createTimeOffUser(t, th, nil, window)
			channel := directChannelBetween(t, th, sender.Id, receiver.Id)
			sent, _ := sendTimeOffTrigger(t, th, channel, sender, at)
			got = append(got, sent)
		}
		assert.Equal(t, []bool{true, true}, got)
	})

	t.Run("malformed time off sends nothing", func(t *testing.T) {
		malformed := createTimeOffUser(t, th, nil, `{"start_date":"2026-12-21"`)
		valid := createTimeOffUser(t, th, nil, window)

		malformedSent, _ := sendTimeOffTrigger(t, th, directChannelBetween(t, th, sender.Id, malformed.Id), sender, at)
		validSent, _ := sendTimeOffTrigger(t, th, directChannelBetween(t, th, sender.Id, valid.Id), sender, at)

		assert.Equal(t, []bool{false, true}, []bool{malformedSent, validSent})
	})
}

func TestSendTimeOffAutoResponseRecipientTimezone(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	kiritimati := model.StringMap{"useAutomaticTimezone": "false", "automaticTimezone": "", "manualTimezone": "Pacific/Kiritimati"}
	minus12 := model.StringMap{"useAutomaticTimezone": "false", "automaticTimezone": "", "manualTimezone": "Etc/GMT+12"}
	// 2026-12-21 01:00 in UTC+14, 2026-12-20 11:00 in UTC, 2026-12-19 23:00 in UTC-12.
	at := timeOffTestMillis(t, "2026-12-20T11:00:00Z")

	trigger := func(t *testing.T, sender, receiver *model.User, createAt int64) bool {
		sent, _ := sendTimeOffTrigger(t, th, directChannelBetween(t, th, sender.Id, receiver.Id), sender, createAt)
		return sent
	}

	t.Run("a window starting on the recipient's date in UTC+14", func(t *testing.T) {
		sender := createTimeOffUser(t, th, minus12, "")
		window := timeOffWindowJSON("2026-12-21", "2026-12-28", "")

		got := []bool{
			trigger(t, sender, createTimeOffUser(t, th, kiritimati, window), at),
			trigger(t, sender, createTimeOffUser(t, th, nil, window), at),
		}

		assert.Equal(t, []bool{true, false}, got)
	})

	t.Run("a window ending on the recipient's date in UTC-12", func(t *testing.T) {
		sender := createTimeOffUser(t, th, kiritimati, "")
		window := timeOffWindowJSON("2026-12-14", "2026-12-19", "")

		got := []bool{
			trigger(t, sender, createTimeOffUser(t, th, minus12, window), at),
			trigger(t, sender, createTimeOffUser(t, th, nil, window), at),
		}

		assert.Equal(t, []bool{true, false}, got)
	})

	t.Run("the automatic timezone is used only when enabled", func(t *testing.T) {
		sender := createTimeOffUser(t, th, nil, "")
		window := timeOffWindowJSON("2026-12-21", "2026-12-28", "")
		automatic := model.StringMap{"useAutomaticTimezone": "true", "automaticTimezone": "Pacific/Kiritimati", "manualTimezone": "Etc/GMT+12"}
		manual := model.StringMap{"useAutomaticTimezone": "false", "automaticTimezone": "Pacific/Kiritimati", "manualTimezone": "Etc/GMT+12"}

		got := []bool{
			trigger(t, sender, createTimeOffUser(t, th, automatic, window), at),
			trigger(t, sender, createTimeOffUser(t, th, manual, window), at),
		}

		assert.Equal(t, []bool{true, false}, got)
	})

	t.Run("the year is shown relative to the recipient's date", func(t *testing.T) {
		sender := createTimeOffUser(t, th, nil, "")
		window := timeOffWindowJSON("2026-12-30", "2027-01-04", "")
		// 2026-12-31 in UTC, already 2027-01-01 in UTC+14.
		newYearsEve := timeOffTestMillis(t, "2026-12-31T12:00:00Z")

		var messages []string
		for _, timezone := range []model.StringMap{nil, kiritimati} {
			receiver := createTimeOffUser(t, th, timezone, window)
			channel := directChannelBetween(t, th, sender.Id, receiver.Id)
			sent, _ := sendTimeOffTrigger(t, th, channel, sender, newYearsEve)
			require.True(t, sent)
			replies := autoResponderPostsIn(t, th, channel.Id)
			require.Len(t, replies, 1)
			messages = append(messages, replies[0].Message)
		}

		assert.Equal(t, []string{"I'm out of office until Mon, Jan 4, 2027.", "I'm out of office until Mon, Jan 4."}, messages)
	})
}

func TestSendTimeOffAutoResponseOncePerRecipientDay(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	window := timeOffWindowJSON("2026-12-21", "2026-12-28", "")
	run := func(t *testing.T, timezone model.StringMap, earlierReply, trigger string) (bool, int) {
		receiver := createTimeOffUser(t, th, timezone, window)
		channel := directChannelBetween(t, th, th.BasicUser.Id, receiver.Id)
		saveTimeOffTestPost(t, th, channel.Id, receiver.Id, timeOffTestMillis(t, earlierReply), model.PostTypeAutoResponder, "")
		sent, _ := sendTimeOffTrigger(t, th, channel, th.BasicUser, timeOffTestMillis(t, trigger))
		return sent, len(autoResponderPostsIn(t, th, channel.Id))
	}

	// In UTC+14 both instants are on 2026-12-22, but they fall on different UTC days.
	sameLocalDaySent, sameLocalDayCount := run(t,
		model.StringMap{"useAutomaticTimezone": "false", "manualTimezone": "Pacific/Kiritimati"},
		"2026-12-21T11:00:00Z", "2026-12-22T09:00:00Z")
	// In UTC-12 the earlier reply was on 2026-12-21 and the message is on 2026-12-22, the same UTC day.
	nextLocalDaySent, nextLocalDayCount := run(t,
		model.StringMap{"useAutomaticTimezone": "false", "manualTimezone": "Etc/GMT+12"},
		"2026-12-22T11:00:00Z", "2026-12-22T13:00:00Z")

	assert.Equal(t, []bool{false, true}, []bool{sameLocalDaySent, nextLocalDaySent})
	assert.Equal(t, []int{1, 2}, []int{sameLocalDayCount, nextLocalDayCount})
}

func TestSendTimeOffAutoResponseHidesBackupFromSender(t *testing.T) {
	th := Setup(t).InitBasic(t)

	visible := createTimeOffUser(t, th, nil, "")
	// Without view_members on system_user, the sender only sees people who share a team or channel.
	th.RemovePermissionFromRole(t, model.PermissionViewMembers.Id, model.SystemUserRoleId)
	t.Cleanup(func() { th.AddPermissionToRole(t, model.PermissionViewMembers.Id, model.SystemUserRoleId) })
	invisible := th.CreateUser(t)
	canSee, appErr := th.App.UserCanSeeOtherUser(th.Context, th.BasicUser.Id, invisible.Id)
	require.Nil(t, appErr)
	require.False(t, canSee, "test setup: the sender must not be able to see this user")

	at := timeOffTestMillis(t, "2026-12-22T12:00:00Z")
	var messages []string
	for _, backup := range []*model.User{invisible, visible} {
		receiver := createTimeOffUser(t, th, nil, timeOffWindowJSON("2026-12-21", "2026-12-28", backup.Id))
		channel := directChannelBetween(t, th, th.BasicUser.Id, receiver.Id)
		sent, _ := sendTimeOffTrigger(t, th, channel, th.BasicUser, at)
		require.True(t, sent)
		replies := autoResponderPostsIn(t, th, channel.Id)
		require.Len(t, replies, 1)
		messages = append(messages, replies[0].Message)
	}

	assert.Equal(t, []string{
		"I'm out of office until Mon, Dec 28.",
		"I'm out of office until Mon, Dec 28. For anything urgent, contact @" + visible.Username + ".",
	}, messages)
}

func TestTimeOffAutoResponseFromCreatePost(t *testing.T) {
	mainHelper.Parallel(t)
	th := Setup(t).InitBasic(t)

	today := time.Now().UTC()
	end := today.AddDate(0, 0, 1)
	layout := "Mon, Jan 2"
	if end.Year() != today.Year() {
		layout = "Mon, Jan 2, 2006"
	}
	receiver := createTimeOffUser(t, th, nil, timeOffWindowJSON(today.AddDate(0, 0, -1).Format("2006-01-02"), end.Format("2006-01-02"), ""))

	dm := func(t *testing.T, sender *model.User) (*model.Channel, *model.Post) {
		channel := directChannelBetween(t, th, sender.Id, receiver.Id)
		post, _, appErr := th.App.CreatePost(th.Context, &model.Post{
			ChannelId: channel.Id,
			UserId:    sender.Id,
			Message:   "are you around? " + model.NewId(),
		}, channel, model.CreatePostFlags{SetOnline: true})
		require.Nil(t, appErr)
		return channel, post
	}

	channel, first := dm(t, th.BasicUser)
	require.Eventually(t, func() bool { return len(autoResponderPostsIn(t, th, channel.Id)) == 1 },
		10*time.Second, 100*time.Millisecond, "the first DM gets an automatic reply")
	replies := autoResponderPostsIn(t, th, channel.Id)
	require.Len(t, replies, 1)
	assert.Equal(t, "I'm out of office until "+end.Format(layout)+".", replies[0].Message)
	assert.Equal(t, first.Id, replies[0].RootId)
	assert.Equal(t, receiver.Id, replies[0].UserId)

	dm(t, th.BasicUser)
	assert.Never(t, func() bool { return len(autoResponderPostsIn(t, th, channel.Id)) > 1 },
		3*time.Second, 100*time.Millisecond, "a second DM the same day gets no second reply")

	require.Nil(t, th.App.RemoveTimeOff(th.Context, receiver.Id))
	otherChannel, _ := dm(t, createTimeOffUser(t, th, nil, ""))
	assert.Never(t, func() bool { return len(autoResponderPostsIn(t, th, otherChannel.Id)) > 0 },
		3*time.Second, 100*time.Millisecond, "no reply once time off is cleared")
}
