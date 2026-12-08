import type {
    Channel,
    ChannelMembership,
    CreatePostRequest,
    LoginResult,
    PaginatedPostList,
    Post,
    PostList,
    Reaction,
    ServerErrorPayload,
    StatusOK,
    Team,
    TeamUnread,
    UserProfile,
    UserThreadList,
} from './types';

const API_PREFIX = '/api/v4';

export class MattermostApiError extends Error {
    readonly statusCode: number;
    readonly serverErrorId?: string;
    readonly detailedError?: string;
    readonly requestId?: string;

    constructor(
        message: string,
        statusCode: number,
        payload?: ServerErrorPayload,
    ) {
        super(message);
        this.name = 'MattermostApiError';
        this.statusCode = statusCode;
        this.serverErrorId = payload?.id;
        this.detailedError = payload?.detailed_error;
        this.requestId = payload?.request_id;
    }

    get isUnauthorized(): boolean {
        return this.statusCode === 401;
    }
}

export function normalizeServerUrl(rawUrl: string): string {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
        throw new Error('Server URL is required.');
    }

    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
    const isLocalHost = /^(localhost|127\.0\.0\.1|10\.0\.2\.2|\[::1\])(:|\/|$)/i.test(trimmed);
    const withScheme = hasScheme ? trimmed : `${isLocalHost ? 'http' : 'https'}://${trimmed}`;

    let parsed: URL;
    try {
        parsed = new URL(withScheme);
    } catch {
        throw new Error('Enter a valid server URL (for example, https://chat.example.com).');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Server URL must use http:// or https://.');
    }

    if (!parsed.hostname) {
        throw new Error('Enter a valid server hostname.');
    }

    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (pathname.endsWith(API_PREFIX)) {
        pathname = pathname.slice(0, -API_PREFIX.length);
    }

    return `${parsed.origin}${pathname}`;
}

export function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
    const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== '');
    if (entries.length === 0) {
        return '';
    }

    const query = entries
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
        .join('&');

    return `?${query}`;
}

export type GetChannelPostsOptions = {
    page?: number;
    perPage?: number;
    before?: string;
    after?: string;
    since?: number;
    collapsedThreads?: boolean;
};

export type GetPostThreadOptions = {
    perPage?: number;
    fromCreateAt?: number;
    fromPost?: string;
    direction?: 'up' | 'down';
    collapsedThreads?: boolean;
};

export type GetUserThreadsOptions = {
    perPage?: number;
    unread?: boolean;
    since?: number;
};

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class MattermostClient {
    private serverUrl: string;
    private token: string;
    private readonly fetchFn: FetchLike;

    constructor(serverUrl = '', token = '', fetchFn: FetchLike = globalThis.fetch.bind(globalThis)) {
        this.serverUrl = serverUrl ? normalizeServerUrl(serverUrl) : '';
        this.token = token;
        this.fetchFn = fetchFn;
    }

    setServerUrl(serverUrl: string): void {
        this.serverUrl = serverUrl ? normalizeServerUrl(serverUrl) : '';
    }

    getServerUrl(): string {
        return this.serverUrl;
    }

    setToken(token: string): void {
        this.token = token;
    }

    getToken(): string {
        return this.token;
    }

    clearSession(): void {
        this.token = '';
    }

    getBaseRoute(): string {
        if (!this.serverUrl) {
            throw new Error('MattermostClient server URL is not configured.');
        }
        return `${this.serverUrl}${API_PREFIX}`;
    }

    private async requestWithResponse<T>(
        path: string,
        init: RequestInit = {},
    ): Promise<{data: T; headers: Headers; status: number}> {
        const headers: Record<string, string> = {
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
        };

        if (init.body !== undefined) {
            headers['Content-Type'] = 'application/json';
        }

        if (this.token) {
            headers.Authorization = `Bearer ${this.token}`;
        }

        if (init.headers) {
            const provided = new Headers(init.headers);
            provided.forEach((value, key) => {
                headers[key] = value;
            });
        }

        const url = `${this.getBaseRoute()}${path}`;
        let response: Response;
        try {
            response = await this.fetchFn(url, {
                ...init,
                headers,
            });
        } catch (err) {
            const detail = err instanceof Error ? err.message : 'Network request failed';
            throw new MattermostApiError(
                `Unable to reach the Mattermost server. Check the URL and network connection. (${detail})`,
                0,
            );
        }

        const rawText = await response.text();
        let parsed: unknown = undefined;
        if (rawText) {
            try {
                parsed = JSON.parse(rawText);
            } catch {
                parsed = rawText;
            }
        }

        if (!response.ok) {
            const errorPayload = (parsed && typeof parsed === 'object') ? (parsed as ServerErrorPayload) : undefined;
            const message = errorPayload?.message || `Request failed with status ${response.status}`;
            throw new MattermostApiError(message, response.status, errorPayload);
        }

        return {
            data: parsed as T,
            headers: response.headers,
            status: response.status,
        };
    }

    private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
        const {data} = await this.requestWithResponse<T>(path, init);
        return data;
    }

    // Auth & Users

    async login(loginId: string, password: string, mfaToken = ''): Promise<LoginResult> {
        const body: Record<string, string> = {
            login_id: loginId.trim(),
            password,
            device_id: '',
        };
        if (mfaToken.trim()) {
            body.token = mfaToken.trim();
        }

        const {data: user, headers} = await this.requestWithResponse<UserProfile>('/users/login', {
            method: 'POST',
            body: JSON.stringify(body),
        });

        const token = headers.get('Token') ?? headers.get('token') ?? '';
        if (!token) {
            throw new MattermostApiError(
                'Login succeeded, but the server did not return a session token.',
                500,
            );
        }

        this.setToken(token);
        return {user, token};
    }

    async logout(): Promise<StatusOK> {
        try {
            return await this.request<StatusOK>('/users/logout', {
                method: 'POST',
            });
        } finally {
            this.clearSession();
        }
    }

    getMe(): Promise<UserProfile> {
        return this.request<UserProfile>('/users/me', {method: 'GET'});
    }

    getUsersByIds(userIds: string[]): Promise<UserProfile[]> {
        return this.request<UserProfile[]>('/users/ids', {
            method: 'POST',
            body: JSON.stringify(userIds),
        });
    }

    // Teams

    getMyTeams(): Promise<Team[]> {
        return this.request<Team[]>('/users/me/teams', {method: 'GET'});
    }

    getMyTeamsUnread(): Promise<TeamUnread[]> {
        return this.request<TeamUnread[]>('/users/me/teams/unread', {method: 'GET'});
    }

    // Channels

    getMyChannels(teamId: string, includeDeleted = false): Promise<Channel[]> {
        const query = buildQueryString({include_deleted: includeDeleted || undefined});
        return this.request<Channel[]>(`/users/me/teams/${encodeURIComponent(teamId)}/channels${query}`, {
            method: 'GET',
        });
    }

    getMyChannelMembers(teamId: string): Promise<ChannelMembership[]> {
        return this.request<ChannelMembership[]>(`/users/me/teams/${encodeURIComponent(teamId)}/channels/members`, {
            method: 'GET',
        });
    }

    viewChannel(channelId: string, prevChannelId = ''): Promise<StatusOK> {
        return this.request<StatusOK>('/channels/members/me/view', {
            method: 'POST',
            body: JSON.stringify({
                channel_id: channelId,
                prev_channel_id: prevChannelId,
            }),
        });
    }

    // Posts & Threads

    getChannelPosts(channelId: string, options: GetChannelPostsOptions = {}): Promise<PostList> {
        const query = buildQueryString({
            page: options.page,
            per_page: options.perPage,
            before: options.before,
            after: options.after,
            since: options.since,
            collapsedThreads: options.collapsedThreads,
        });
        return this.request<PostList>(`/channels/${encodeURIComponent(channelId)}/posts${query}`, {
            method: 'GET',
        });
    }

    createPost(post: CreatePostRequest): Promise<Post> {
        return this.request<Post>('/posts', {
            method: 'POST',
            body: JSON.stringify(post),
        });
    }

    getPostThread(postId: string, options: GetPostThreadOptions = {}): Promise<PaginatedPostList> {
        const query = buildQueryString({
            perPage: options.perPage,
            fromCreateAt: options.fromCreateAt,
            fromPost: options.fromPost,
            direction: options.direction,
            collapsedThreads: options.collapsedThreads,
        });
        return this.request<PaginatedPostList>(`/posts/${encodeURIComponent(postId)}/thread${query}`, {
            method: 'GET',
        });
    }

    getUserThreads(teamId: string, options: GetUserThreadsOptions = {}): Promise<UserThreadList> {
        const query = buildQueryString({
            per_page: options.perPage,
            unread: options.unread,
            since: options.since,
        });
        return this.request<UserThreadList>(`/users/me/teams/${encodeURIComponent(teamId)}/threads${query}`, {
            method: 'GET',
        });
    }

    // Reactions

    addReaction(userId: string, postId: string, emojiName: string): Promise<Reaction> {
        return this.request<Reaction>('/reactions', {
            method: 'POST',
            body: JSON.stringify({
                user_id: userId,
                post_id: postId,
                emoji_name: emojiName,
            }),
        });
    }

    removeReaction(userId: string, postId: string, emojiName: string): Promise<StatusOK> {
        return this.request<StatusOK>(
            `/users/${encodeURIComponent(userId)}/posts/${encodeURIComponent(postId)}/reactions/${encodeURIComponent(emojiName)}`,
            {method: 'DELETE'},
        );
    }

    getReactionsForPost(postId: string): Promise<Reaction[]> {
        return this.request<Reaction[]>(`/posts/${encodeURIComponent(postId)}/reactions`, {
            method: 'GET',
        });
    }
}
