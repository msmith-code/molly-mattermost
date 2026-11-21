// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package api4

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/model"
)

func TestTimeOffAutoReplyJourney(t *testing.T) {
	th := setupTimeOffTest(t)
	ctx := context.Background()

	newMember := func(t *testing.T) (*model.User, *model.Client4) {
		user := th.CreateUser(t)
		th.LinkUserToTeam(t, user, th.BasicTeam)
		return user, loginTimeOffClient(t, th, user)
	}
	userA, clientA := newMember(t)
	userB, _ := newMember(t)
	userC, clientC := newMember(t)

	autoReplies := func(client *model.Client4, channelID string) []*model.Post {
		list, _, err := client.GetPostsForChannel(ctx, channelID, 0, 200, "", false, false)
		if !assert.NoError(t, err) {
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

	// A's timezone is the default (automatic, unset), which resolves to UTC.
	today := time.Now().UTC()
	end := today.AddDate(0, 0, 3)
	layout := "Mon, Jan 2"
	if end.Year() != today.Year() {
		layout = "Mon, Jan 2, 2006"
	}

	// 1. A has active time off with backup B.
	_, resp, err := clientA.SetUserTimeOff(ctx, userA.Id, &model.TimeOff{
		StartDate:    today.AddDate(0, 0, -1).Format("2006-01-02"),
		EndDate:      end.Format("2006-01-02"),
		BackupUserId: userB.Id,
	})
	require.NoError(t, err)
	CheckOKStatus(t, resp)

	// 2. C's DM to A gets an automatic reply from A, threaded under C's message.
	dm, _, err := clientC.CreateDirectChannel(ctx, userC.Id, userA.Id)
	require.NoError(t, err)
	first, _, err := clientC.CreatePost(ctx, &model.Post{ChannelId: dm.Id, Message: "Are you around?"})
	require.NoError(t, err)

	require.Eventually(t, func() bool { return len(autoReplies(clientC, dm.Id)) == 1 },
		10*time.Second, 100*time.Millisecond, "C's DM gets an automatic reply")
	replies := autoReplies(clientC, dm.Id)
	require.Len(t, replies, 1)
	// 5. Type and root_id, as read through GET /channels/{dm}/posts.
	assert.Equal(t, model.PostTypeAutoResponder, replies[0].Type)
	assert.Equal(t, first.Id, replies[0].RootId)
	assert.Equal(t, userA.Id, replies[0].UserId)
	assert.Equal(t, "I'm out of office until "+end.Format(layout)+". For anything urgent, contact @"+userB.Username+".", replies[0].Message)

	// 3. A second DM the same day gets no second reply.
	_, _, err = clientC.CreatePost(ctx, &model.Post{ChannelId: dm.Id, Message: "Still there?"})
	require.NoError(t, err)
	assert.Never(t, func() bool { return len(autoReplies(clientC, dm.Id)) > 1 },
		3*time.Second, 100*time.Millisecond, "a second DM the same day gets no second reply")

	// 4. Once A clears the time off, a DM from someone A hasn't replied to today gets nothing.
	_, err = clientA.RemoveUserTimeOff(ctx, userA.Id)
	require.NoError(t, err)
	userD, clientD := newMember(t)
	dmD, _, err := clientD.CreateDirectChannel(ctx, userD.Id, userA.Id)
	require.NoError(t, err)
	_, _, err = clientD.CreatePost(ctx, &model.Post{ChannelId: dmD.Id, Message: "Are you back?"})
	require.NoError(t, err)
	assert.Never(t, func() bool { return len(autoReplies(clientD, dmD.Id)) > 0 },
		3*time.Second, 100*time.Millisecond, "no reply once time off is cleared")
}
