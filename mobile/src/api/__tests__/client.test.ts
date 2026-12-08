import {MattermostApiError, MattermostClient, normalizeServerUrl} from '../client';

function createMockResponse(
    body: unknown,
    options: {status?: number; headers?: Record<string, string>} = {},
): Response {
    const status = options.status ?? 200;
    const headers = new Headers(options.headers ?? {});
    const textBody = body === undefined ? '' : JSON.stringify(body);

    return {
        ok: status >= 200 && status < 300,
        status,
        headers,
        text: async () => textBody,
    } as unknown as Response;
}

describe('normalizeServerUrl', () => {
    it('adds https:// to bare hostnames and strips trailing slashes and /api/v4', () => {
        expect(normalizeServerUrl('chat.example.com/')).toBe('https://chat.example.com');
        expect(normalizeServerUrl('https://chat.example.com/api/v4/')).toBe('https://chat.example.com');
        expect(normalizeServerUrl('https://chat.example.com/subpath/api/v4')).toBe('https://chat.example.com/subpath');
    });

    it('defaults localhost and loopback addresses to http://', () => {
        expect(normalizeServerUrl('localhost:8065')).toBe('http://localhost:8065');
        expect(normalizeServerUrl('127.0.0.1:8065/')).toBe('http://127.0.0.1:8065');
    });

    it('rejects empty or non-http(s) URLs', () => {
        expect(() => normalizeServerUrl('   ')).toThrow('Server URL is required.');
        expect(() => normalizeServerUrl('ftp://chat.example.com')).toThrow('http:// or https://');
    });
});

describe('MattermostClient', () => {
    it('logs in, captures Token header, and sends Bearer token on subsequent requests', async () => {
        const mockUser = {
            id: 'user-1',
            username: 'alice',
            email: 'alice@example.com',
            first_name: 'Alice',
            last_name: 'Smith',
            nickname: '',
            position: '',
            roles: 'system_user',
            locale: 'en',
            create_at: 1,
            update_at: 1,
            delete_at: 0,
        };

        const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>()
            .mockResolvedValueOnce(createMockResponse(mockUser, {headers: {Token: 'session-tok-123'}}))
            .mockResolvedValueOnce(createMockResponse([]));

        const client = new MattermostClient('https://chat.example.com', '', fetchMock);
        const result = await client.login('alice@example.com', 'secret');

        expect(result).toEqual({user: mockUser, token: 'session-tok-123'});
        expect(client.getToken()).toBe('session-tok-123');

        expect(fetchMock).toHaveBeenNthCalledWith(
            1,
            'https://chat.example.com/api/v4/users/login',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({
                    login_id: 'alice@example.com',
                    password: 'secret',
                    device_id: '',
                }),
                headers: expect.objectContaining({
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                }),
            }),
        );

        await client.getMyTeams();
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            'https://chat.example.com/api/v4/users/me/teams',
            expect.objectContaining({
                method: 'GET',
                headers: expect.objectContaining({
                    Authorization: 'Bearer session-tok-123',
                }),
            }),
        );
    });

    it('throws MattermostApiError when login response omits Token header', async () => {
        const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>()
            .mockResolvedValueOnce(createMockResponse({id: 'user-1'}));

        const client = new MattermostClient('https://chat.example.com', '', fetchMock);
        await expect(client.login('alice', 'secret')).rejects.toThrow(MattermostApiError);
    });

    it('parses Mattermost server error payloads and sets isUnauthorized for 401', async () => {
        const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>()
            .mockResolvedValueOnce(
                createMockResponse(
                    {
                        id: 'api.user.login.invalid_credentials_email_username',
                        message: 'Enter a valid email or username and/or password.',
                        status_code: 401,
                    },
                    {status: 401},
                ),
            );

        const client = new MattermostClient('https://chat.example.com', '', fetchMock);

        let caught: unknown;
        try {
            await client.login('alice', 'wrong');
        } catch (err) {
            caught = err;
        }

        expect(caught).toBeInstanceOf(MattermostApiError);
        const apiErr = caught as MattermostApiError;
        expect(apiErr.statusCode).toBe(401);
        expect(apiErr.isUnauthorized).toBe(true);
        expect(apiErr.serverErrorId).toBe('api.user.login.invalid_credentials_email_username');
        expect(apiErr.message).toBe('Enter a valid email or username and/or password.');
    });

    it('calls channels, posts, threads, and reactions endpoints with expected routes and bodies', async () => {
        const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>()
            .mockResolvedValue(createMockResponse({status: 'OK'}));

        const client = new MattermostClient('https://chat.example.com', 'tok-1', fetchMock);

        await client.getMyChannels('team1');
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/users/me/teams/team1/channels',
            expect.objectContaining({method: 'GET'}),
        );

        await client.getChannelPosts('chan1', {page: 1, perPage: 30});
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/channels/chan1/posts?page=1&per_page=30',
            expect.objectContaining({method: 'GET'}),
        );

        await client.createPost({channel_id: 'chan1', message: 'Hello!', root_id: 'root1'});
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/posts',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({channel_id: 'chan1', message: 'Hello!', root_id: 'root1'}),
            }),
        );

        await client.getPostThread('root1', {perPage: 25, direction: 'down'});
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/posts/root1/thread?perPage=25&direction=down',
            expect.objectContaining({method: 'GET'}),
        );

        await client.getUserThreads('team1', {unread: true, perPage: 20});
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/users/me/teams/team1/threads?per_page=20&unread=true',
            expect.objectContaining({method: 'GET'}),
        );

        await client.addReaction('user1', 'post1', 'thumbsup');
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/reactions',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({user_id: 'user1', post_id: 'post1', emoji_name: 'thumbsup'}),
            }),
        );

        await client.removeReaction('user1', 'post1', 'thumbsup');
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/users/user1/posts/post1/reactions/thumbsup',
            expect.objectContaining({method: 'DELETE'}),
        );

        await client.logout();
        expect(fetchMock).toHaveBeenLastCalledWith(
            'https://chat.example.com/api/v4/users/logout',
            expect.objectContaining({method: 'POST'}),
        );
        expect(client.getToken()).toBe('');
    });
});
