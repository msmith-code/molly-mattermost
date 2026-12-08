export type UserProfile = {
    id: string;
    create_at: number;
    update_at: number;
    delete_at: number;
    username: string;
    email: string;
    nickname: string;
    first_name: string;
    last_name: string;
    position: string;
    roles: string;
    locale: string;
    is_bot?: boolean;
    last_picture_update?: number;
};

export type TeamType = 'O' | 'I';

export type Team = {
    id: string;
    create_at: number;
    update_at: number;
    delete_at: number;
    display_name: string;
    name: string;
    description: string;
    email: string;
    type: TeamType;
    company_name: string;
    allow_open_invite: boolean;
};

export type TeamUnread = {
    team_id: string;
    msg_count: number;
    mention_count: number;
    msg_count_root?: number;
    mention_count_root?: number;
    thread_count?: number;
    thread_mention_count?: number;
};

export type ChannelType = 'O' | 'P' | 'D' | 'G';

export type Channel = {
    id: string;
    create_at: number;
    update_at: number;
    delete_at: number;
    team_id: string;
    type: ChannelType;
    display_name: string;
    name: string;
    header: string;
    purpose: string;
    last_post_at: number;
    last_root_post_at?: number;
    creator_id: string;
    total_msg_count?: number;
    total_msg_count_root?: number;
};

export type ChannelMembership = {
    channel_id: string;
    user_id: string;
    roles: string;
    last_viewed_at: number;
    msg_count: number;
    mention_count: number;
    msg_count_root?: number;
    mention_count_root?: number;
    last_update_at: number;
};

export type Reaction = {
    user_id: string;
    post_id: string;
    emoji_name: string;
    create_at: number;
};

export type PostFileSummary = {
    id: string;
    name: string;
    mime_type: string;
    size: number;
};

export type PostMetadata = {
    reactions?: Reaction[];
    files?: PostFileSummary[];
};

export type Post = {
    id: string;
    create_at: number;
    update_at: number;
    edit_at: number;
    delete_at: number;
    is_pinned: boolean;
    user_id: string;
    channel_id: string;
    root_id: string;
    message: string;
    type: string;
    props: Record<string, unknown>;
    hashtags: string;
    pending_post_id?: string;
    reply_count: number;
    last_reply_at?: number;
    metadata?: PostMetadata;
};

export type PostList = {
    order: string[];
    posts: Record<string, Post>;
    next_post_id: string;
    prev_post_id: string;
};

export type PaginatedPostList = PostList & {
    has_next: boolean;
};

export type CreatePostRequest = {
    channel_id: string;
    message: string;
    root_id?: string;
    file_ids?: string[];
    props?: Record<string, unknown>;
    pending_post_id?: string;
};

export type UserThread = {
    id: string;
    reply_count: number;
    last_reply_at: number;
    last_viewed_at: number;
    participants: ({id: string} | UserProfile)[];
    unread_replies: number;
    unread_mentions: number;
    is_following: boolean;
    post: Post;
};

export type UserThreadList = {
    total: number;
    total_unread_threads: number;
    total_unread_mentions: number;
    threads: UserThread[];
};

export type StatusOK = {
    status: 'OK';
};

export type LoginResult = {
    user: UserProfile;
    token: string;
};

export type ServerErrorPayload = {
    id?: string;
    message?: string;
    detailed_error?: string;
    request_id?: string;
    status_code?: number;
};

export type WebSocketEventName =
    | 'hello'
    | 'posted'
    | 'post_edited'
    | 'post_deleted'
    | 'reaction_added'
    | 'reaction_removed'
    | 'typing'
    | 'channel_created'
    | 'channel_updated'
    | 'channel_deleted'
    | 'channel_viewed'
    | 'direct_added'
    | 'group_added'
    | 'user_added'
    | 'user_removed'
    | 'added_to_team'
    | 'leave_team'
    | 'update_team'
    | 'thread_updated'
    | 'thread_read_changed'
    | 'thread_follow_changed'
    | 'status_change'
    | 'user_updated'
    | (string & {});

export type WebSocketBroadcast = {
    omit_users?: Record<string, boolean> | null;
    user_id?: string;
    channel_id?: string;
    team_id?: string;
    connection_id?: string;
};

export type WebSocketMessage<TData = Record<string, unknown>> = {
    event: WebSocketEventName;
    data: TData;
    broadcast: WebSocketBroadcast;
    seq: number;
};

export type WebSocketConnectionStatus =
    | 'disconnected'
    | 'connecting'
    | 'connected'
    | 'reconnecting';
