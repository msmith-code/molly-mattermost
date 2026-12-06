// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {Post} from '@mattermost/types/posts';

import {getCurrentUserId} from 'mattermost-redux/selectors/entities/common';
import {getPost} from 'mattermost-redux/selectors/entities/posts';

import {PostTypes} from 'utils/constants';

import type {GlobalState} from 'types/store';

/**
 * Returns whether the specified post is a Burn-on-Read message.
 * BoR posts have a special type that distinguishes them from regular posts.
 */
export function isBurnOnReadPost(state: GlobalState, postId: string): boolean {
    const post = getPost(state, postId);
    return isThisPostBurnOnReadPost(post);
}

export function isThisPostBurnOnReadPost(post?: Post): boolean {
    return post?.type === PostTypes.BURN_ON_READ;
}

/**
 * Returns whether the specified Burn-on-Read post should display concealed placeholder.
 * This is true when:
 * - Post is a BoR post
 * - Current user is NOT the sender
 * - Current user has NOT revealed the content yet
 *
 * Note: This should work regardless of feature flag being enabled/disabled.
 * The feature flag only controls creation of NEW BoR messages, not display of existing ones.
 */
export function shouldDisplayConcealedPlaceholder(state: GlobalState, postId: string): boolean {
    const post = getPost(state, postId);
    const currentUserId = getCurrentUserId(state);

    if (!post || post.type !== PostTypes.BURN_ON_READ) {
        return false;
    }

    // Sender never sees concealed placeholder
    if (post.user_id === currentUserId) {
        return false;
    }

    // Show concealed if not yet revealed
    // Post is NOT revealed if metadata.expire_at doesn't exist
    return typeof post.metadata?.expire_at !== 'number';
}
