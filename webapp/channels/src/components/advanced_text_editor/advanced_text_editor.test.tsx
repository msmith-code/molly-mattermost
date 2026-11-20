// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import Permissions from 'mattermost-redux/constants/permissions';

import {onSubmit} from 'actions/views/create_comment';
import {removeDraft, updateDraft} from 'actions/views/drafts';

import type {FileUpload} from 'components/file_upload/file_upload';
import type Textbox from 'components/textbox/textbox';

import mergeObjects from 'packages/mattermost-redux/test/merge_objects';
import {renderWithContext, userEvent, screen} from 'tests/react_testing_utils';
import Constants, {Locations, StoragePrefixes} from 'utils/constants';
import {TestHelper} from 'utils/test_helper';

import type {PostDraft} from 'types/store/draft';

import AdvancedTextEditor from './advanced_text_editor';
import type {Props} from './advanced_text_editor';

jest.mock('actions/views/drafts', () => ({
    ...jest.requireActual('actions/views/drafts'),
    updateDraft: jest.fn((...args) => ({type: 'MOCK_UPDATE_DRAFT', args})),
    removeDraft: jest.fn((...args) => ({type: 'MOCK_REMOVE_DRAFT', args})),
}));

jest.mock('actions/views/create_comment', () => ({
    ...jest.requireActual('actions/views/create_comment'),
    onSubmit: jest.fn(() => () => Promise.resolve({created: true})),
}));

jest.mock('utils/exec_commands.ts', () => ({
    focusAndInsertText: (element: HTMLElement, text: string) => {
        element.focus();

        if ('value' in element && 'selectionStart' in element) {
            const textbox = element as HTMLTextAreaElement;
            const textBefore = textbox.value.substring(0, textbox.selectionStart);
            const textAfter = textbox.value.substring(textbox.selectionEnd);
            textbox.value = textBefore + text + textAfter;

            textbox.selectionStart = textBefore.length + text.length;
            textbox.selectionEnd = textbox.selectionStart;
        }
    },
}));

const mockedRemoveDraft = jest.mocked(removeDraft);
const mockedUpdateDraft = jest.mocked(updateDraft);
const mockedOnSubmit = jest.mocked(onSubmit);

const currentUserId = 'current_user_id';
const channelId = 'current_channel_id';
const otherChannelId = 'other_channel_id';

const initialState = {
    entities: {
        general: {
            config: {
                EnableConfirmNotificationsToChannel: 'false',
                EnableCustomGroups: 'false',
                PostPriority: 'false',
                ExperimentalTimezone: 'false',
                EnableCustomEmoji: 'false',
                AllowSyncedDrafts: 'false',
            },
            license: {
                IsLicensed: 'false',
                LDAPGroups: 'false',
            },
        },
        channels: {
            channels: {
                current_channel_id: TestHelper.getChannelMock({
                    id: 'current_channel_id',
                    team_id: 'current_team_id',
                    display_name: 'Test Channel',
                }),
                other_channel_id: TestHelper.getChannelMock({
                    id: 'other_channel_id',
                    team_id: 'current_team_id',
                    display_name: 'Other Channel',
                }),
            },
            stats: {
                current_channel_id: {
                    member_count: 1,
                },
                other_channel_id: {
                    member_count: 1,
                },
            },
            roles: {
                current_channel_id: new Set(['channel_roles']),
                other_channel_id: new Set(['channel_roles']),
            },
        },
        roles: {
            roles: {
                user_roles: {permissions: [Permissions.CREATE_POST]},
            },
        },
        teams: {
            currentTeamId: 'current_team_id',
            teams: {
                current_team_id: TestHelper.getTeamMock({id: 'current_team_id'}),
            },
            myMembers: {
                current_team_id: TestHelper.getTeamMembershipMock({roles: 'team_roles'}),
            },
        },
        users: {
            currentUserId: 'current_user_id',
            profiles: {
                current_user_id: TestHelper.getUserMock({
                    id: 'current_user_id',
                    roles: 'user_roles',
                    timezone: {
                        useAutomaticTimezone: 'true',
                        automaticTimezone: 'America/New_York',
                        manualTimezone: '',
                    }}),
            },
            statuses: {
                current_user_id: 'online',
            },
        },
    },
    websocket: {
        connectionId: 'connection_id',
    },
};

const emptyDraft: PostDraft = {
    message: '',
    uploadsInProgress: [],
    fileInfos: [],
    channelId,
    rootId: '',
    createAt: 0,
    updateAt: 0,
};

const baseProps = {
    location: 'CENTER',
    message: '',
    showEmojiPicker: false,
    uploadsProgressPercent: {},
    channelId,
    rootId: '',
    errorClass: null,
    serverError: null,
    postError: null,
    isFormattingBarHidden: false,
    draft: emptyDraft,
    badConnection: false,
    handleSubmit: jest.fn(),
    removePreview: jest.fn(),
    showSendTutorialTip: false,
    setShowPreview: jest.fn(),
    shouldShowPreview: false,
    maxPostSize: 100,
    canPost: true,
    applyMarkdown: jest.fn(),
    useChannelMentions: false,
    currentChannelTeammateUsername: '',
    currentUserId,
    canUploadFiles: true,
    enableEmojiPicker: true,
    enableGifPicker: true,
    handleBlur: jest.fn(),
    handlePostError: jest.fn(),
    emitTypingEvent: jest.fn(),
    handleMouseUpKeyUp: jest.fn(),
    postMsgKeyPress: jest.fn(),
    handleChange: jest.fn(),
    toggleEmojiPicker: jest.fn(),
    handleGifClick: jest.fn(),
    handleEmojiClick: jest.fn(),
    hideEmojiPicker: jest.fn(),
    toggleAdvanceTextEditor: jest.fn(),
    handleUploadProgress: jest.fn(),
    handleUploadError: jest.fn(),
    handleFileUploadComplete: jest.fn(),
    handleUploadStart: jest.fn(),
    handleFileUploadChange: jest.fn(),
    getFileUploadTarget: jest.fn(),
    fileUploadRef: React.createRef<FileUpload>(),
    prefillMessage: jest.fn(),
    textboxRef: React.createRef<Textbox>(),
    isThreadView: false,
    ctrlSend: true,
    codeBlockOnCtrlEnter: true,
    onMessageChange: jest.fn(),
    onEditLatestPost: jest.fn(),
    loadPrevMessage: jest.fn(),
    loadNextMessage: jest.fn(),
    replyToLastPost: jest.fn(),
};

describe('components/avanced_text_editor/advanced_text_editor', () => {
    describe('keyDown behavior', () => {
        it('ESC should blur the input', async () => {
            renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                />,
                mergeObjects(initialState, {
                    entities: {
                        roles: {
                            roles: {
                                user_roles: {permissions: [Permissions.CREATE_POST]},
                            },
                        },
                    },
                }),
            );
            const textbox = screen.getByTestId('post_textbox');

            await userEvent.type(textbox, 'something{escape}');

            expect(textbox).not.toHaveFocus();
            expect(mockedUpdateDraft).not.toHaveBeenCalled();
        });

        it('ESC should blur the input and reset draft when in editing mode', async () => {
            jest.useFakeTimers();
            const props = {
                ...baseProps,
                isInEditMode: true,
            };
            renderWithContext(
                <AdvancedTextEditor
                    {...props}
                />,
                mergeObjects(initialState, {
                    entities: {
                        roles: {
                            roles: {
                                user_roles: {permissions: [Permissions.CREATE_POST]},
                            },
                        },
                    },
                }),
            );
            const textbox = screen.getByTestId('edit_textbox');
            await userEvent.type(textbox, 'something{escape}', {advanceTimers: jest.advanceTimersByTime});
            expect(textbox).not.toHaveFocus();

            // save is called with a short delayed after pressing escape key
            jest.advanceTimersByTime(Constants.SAVE_DRAFT_TIMEOUT + 50);
            expect(mockedRemoveDraft).toHaveBeenCalled();
            expect(mockedUpdateDraft).not.toHaveBeenCalled();

            jest.useRealTimers();
        });
    });

    it('should set the textbox value to an existing draft on mount and when changing channels', async () => {
        const {rerender} = renderWithContext(
            <AdvancedTextEditor
                {...baseProps}
            />,
            mergeObjects(initialState, {
                storage: {
                    storage: {
                        [StoragePrefixes.DRAFT + channelId]: {
                            value: TestHelper.getPostDraftMock({
                                message: 'original draft',
                            }),
                        },
                        [StoragePrefixes.DRAFT + otherChannelId]: {
                            value: TestHelper.getPostDraftMock({
                                message: 'a different draft',
                            }),
                        },
                    },
                },
            }),
        );

        expect(screen.getByPlaceholderText('Write to Test Channel')).toHaveValue('original draft');

        rerender(
            <AdvancedTextEditor
                {...baseProps}
                channelId={otherChannelId}
            />,
        );

        expect(screen.getByPlaceholderText('Write to Other Channel')).toHaveValue('a different draft');
    });

    it('should save a new draft when changing channels', async () => {
        const {rerender} = renderWithContext(
            <AdvancedTextEditor
                {...baseProps}
            />,
            initialState,
        );

        await userEvent.type(screen.getByPlaceholderText('Write to Test Channel'), 'some text');

        expect(mockedUpdateDraft).not.toHaveBeenCalled();

        rerender(
            <AdvancedTextEditor
                {...baseProps}
                channelId={otherChannelId}
            />,
        );

        expect(mockedUpdateDraft).toHaveBeenCalled();
        expect(mockedUpdateDraft.mock.calls[0][1]).toMatchObject({
            message: 'some text',
            show: true,
        });
    });

    it('MM-60541 should not save an unmodified draft when changing channels', async () => {
        const {rerender} = renderWithContext(
            <AdvancedTextEditor
                {...baseProps}
            />,
            mergeObjects(initialState, {
                storage: {
                    storage: {
                        [StoragePrefixes.DRAFT + channelId]: {
                            value: TestHelper.getPostDraftMock({
                                message: 'original draft',
                            }),
                        },
                    },
                },
            }),
        );

        expect(mockedUpdateDraft).not.toHaveBeenCalled();

        rerender(
            <AdvancedTextEditor
                {...baseProps}
                channelId={otherChannelId}
            />,
        );

        expect(mockedUpdateDraft).not.toHaveBeenCalled();
    });

    it('should save an updated draft when changing channels', async () => {
        const {rerender} = renderWithContext(
            <AdvancedTextEditor
                {...baseProps}
            />,
            mergeObjects(initialState, {
                storage: {
                    storage: {
                        [StoragePrefixes.DRAFT + channelId]: {
                            value: TestHelper.getPostDraftMock({
                                message: 'original draft',
                            }),
                        },
                    },
                },
            }),
        );

        await userEvent.type(screen.getByPlaceholderText('Write to Test Channel'), ' plus some new text');

        expect(mockedUpdateDraft).not.toHaveBeenCalled();

        rerender(
            <AdvancedTextEditor
                {...baseProps}
                channelId={otherChannelId}
            />,
        );

        expect(mockedUpdateDraft).toHaveBeenCalled();
        expect(mockedUpdateDraft.mock.calls[0][1]).toMatchObject({
            message: 'original draft plus some new text',
            show: true,
        });
    });

    it('should deleted a deleted draft when changing channels', async () => {
        const {rerender} = renderWithContext(
            <AdvancedTextEditor
                {...baseProps}
            />,
            mergeObjects(initialState, {
                storage: {
                    storage: {
                        [StoragePrefixes.DRAFT + channelId]: {
                            value: TestHelper.getPostDraftMock({
                                message: 'original draft',
                            }),
                        },
                    },
                },
            }),
        );

        await userEvent.clear(screen.getByPlaceholderText('Write to Test Channel'));

        expect(mockedRemoveDraft).not.toHaveBeenCalled();
        expect(mockedUpdateDraft).not.toHaveBeenCalled();

        rerender(
            <AdvancedTextEditor
                {...baseProps}
                channelId={otherChannelId}
            />,
        );

        expect(mockedRemoveDraft).toHaveBeenCalled();
        expect(mockedUpdateDraft).not.toHaveBeenCalled();
    });

    it('MM-60541 should not attempt to delete a non-existent draft when changing channels', async () => {
        const {rerender} = renderWithContext(
            <AdvancedTextEditor
                {...baseProps}
            />,
            initialState,
        );

        expect(mockedRemoveDraft).not.toHaveBeenCalled();
        expect(mockedUpdateDraft).not.toHaveBeenCalled();

        rerender(
            <AdvancedTextEditor
                {...baseProps}
                channelId={otherChannelId}
            />,
        );

        expect(mockedRemoveDraft).not.toHaveBeenCalled();
        expect(mockedUpdateDraft).not.toHaveBeenCalled();
    });

    it('should show @mention warning when a mention exists in the message', () => {
        const props = {
            ...baseProps,
            rootId: 'post_id_1',
            isInEditMode: true,
        };

        renderWithContext(
            <AdvancedTextEditor
                {...props}
            />,
            mergeObjects(initialState, {
                storage: {
                    storage: {
                        [StoragePrefixes.COMMENT_DRAFT + 'post_id_1']: {
                            value: TestHelper.getPostDraftMock({
                                message: 'mentioning @user',
                            }),
                        },
                    },
                },
            }),
        );

        expect(screen.getByText('Editing this message with an \'@mention\' will not notify the recipient.')).toBeVisible();
    });

    it('should have file upload overlay', () => {
        const props: Props = {
            ...baseProps,
        };

        const {container, rerender} = renderWithContext(
            <AdvancedTextEditor
                {...props}
            />,
        );
        expect(container.querySelector('#createPostFileDropOverlay')).toBeVisible();

        props.rootId = 'post_id_1';
        rerender(<AdvancedTextEditor {...props}/>);
        expect(container.querySelector('#createCommentFileDropOverlay')).toBeVisible();

        // in center channel editing a post
        props.isInEditMode = true;
        rerender(<AdvancedTextEditor {...props}/>);
        expect(container.querySelector('#editPostFileDropOverlay')).toBeVisible();

        // in RHS editing a post
        props.location = Locations.RHS_COMMENT;
        rerender(<AdvancedTextEditor {...props}/>);
        expect(container.querySelector('#editPostFileDropOverlay')).toBeVisible();

        // in threads
        props.isThreadView = true;
        rerender(<AdvancedTextEditor {...props}/>);
        expect(container.querySelector('#editPostFileDropOverlay')).toBeVisible();
    });

    describe('emoji picker', () => {
        const testState = mergeObjects(initialState, {
            entities: {
                general: {
                    config: {
                        EnableEmojiPicker: 'true',
                    },
                },
            },
        });

        it('should add emojis to the end of the text', async () => {
            renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                />,
                testState,
            );

            const textbox = screen.getByPlaceholderText('Write to Test Channel') as HTMLTextAreaElement;

            expect(textbox).toHaveValue('');

            // Open the emoji picker and select an emoji
            await userEvent.click(screen.getByRole('button', {name: 'select an emoji'}));
            await userEvent.click(screen.getByRole('button', {name: 'blush emoji'}));

            expect(textbox).toHaveFocus();
            expect(textbox).toHaveValue('\uD83D\uDE0A ');
            expect(textbox.selectionStart).toEqual(3);
            expect(textbox.selectionEnd).toEqual(3);

            // Do it again
            await userEvent.click(screen.getByRole('button', {name: 'select an emoji'}));
            await userEvent.click(screen.getByRole('button', {name: 'relaxed emoji'}));

            expect(textbox).toHaveFocus();
            expect(textbox).toHaveValue('\uD83D\uDE0A \u263A\uFE0F ');
            expect(textbox.selectionStart).toEqual(6);
            expect(textbox.selectionEnd).toEqual(6);
        });

        it('should add a space after the existing text if needed', async () => {
            renderWithContext(
                <AdvancedTextEditor {...baseProps}/>,
                testState,
            );

            const textbox = screen.getByPlaceholderText('Write to Test Channel') as HTMLTextAreaElement;

            await userEvent.type(textbox, 'This is some text');

            expect(textbox).toHaveValue('This is some text');

            // Open the emoji picker and select an emoji
            await userEvent.click(screen.getByRole('button', {name: 'select an emoji'}));
            await userEvent.click(screen.getByRole('button', {name: 'blush emoji'}));

            expect(textbox).toHaveFocus();
            expect(textbox).toHaveValue('This is some text \uD83D\uDE0A ');
            expect(textbox.selectionStart).toEqual(21);
            expect(textbox.selectionEnd).toEqual(21);
        });

        it('should be able to add an emoji in the middle of the text', async () => {
            renderWithContext(
                <AdvancedTextEditor {...baseProps}/>,
                testState,
            );

            const textbox = screen.getByPlaceholderText('Write to Test Channel') as HTMLTextAreaElement;

            await userEvent.type(textbox, 'aaabbb');
            expect(textbox).toHaveValue('aaabbb');

            // Move into the middle of the text
            await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');

            expect(textbox).toHaveValue('aaabbb');

            // Open the emoji picker and select an emoji
            await userEvent.click(screen.getByRole('button', {name: 'select an emoji'}));
            await userEvent.click(screen.getByRole('button', {name: 'blush emoji'}));

            expect(textbox).toHaveFocus();
            expect(textbox).toHaveValue('aaa \uD83D\uDE0A bbb');
            expect(textbox.selectionStart).toEqual(7);
            expect(textbox.selectionEnd).toEqual(textbox.selectionEnd);
        });

        it('should be able to add an emoji in the middle of the text without adding an extra space', async () => {
            renderWithContext(
                <AdvancedTextEditor {...baseProps}/>,
                testState,
            );

            const textbox = screen.getByPlaceholderText('Write to Test Channel') as HTMLTextAreaElement;

            await userEvent.type(textbox, 'aaabbb');
            expect(textbox).toHaveValue('aaabbb');

            // Move into the middle of the text
            await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft} ');

            expect(textbox).toHaveValue('aaa bbb');

            // Open the emoji picker and select an emoji
            await userEvent.click(screen.getByRole('button', {name: 'select an emoji'}));
            await userEvent.click(screen.getByRole('button', {name: 'blush emoji'}));

            expect(textbox).toHaveFocus();
            expect(textbox).toHaveValue('aaa \uD83D\uDE0A bbb');
            expect(textbox.selectionStart).toEqual(7);
            expect(textbox.selectionEnd).toEqual(textbox.selectionEnd);
        });
    });

    describe('composer placeholder', () => {
        const suffixState = {
            plugins: {
                components: {
                    ComposerPlaceholder: [
                        {
                            id: 'suffix-1',
                            pluginId: 'test-plugin',
                            transform: (placeholder: string) => `${placeholder} (encrypted)`,
                        },
                    ],
                },
            },
        };

        it('appends registered suffix to the composer placeholder', () => {
            renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                />,
                mergeObjects(initialState, suffixState),
            );

            expect(screen.getByPlaceholderText('Write to Test Channel (encrypted)')).toBeInTheDocument();
        });

        it('appends suffix to the thread-reply placeholder', () => {
            renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                    rootId='root-post-id'
                />,
                mergeObjects(initialState, suffixState),
            );

            expect(screen.getByPlaceholderText('Reply to this thread... (encrypted)')).toBeInTheDocument();
        });

        it('appends suffix to the read-only channel placeholder', () => {
            renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                />,
                mergeObjects(mergeObjects(initialState, suffixState), {
                    entities: {
                        roles: {
                            roles: {
                                user_roles: {permissions: []},
                            },
                        },
                    },
                }),
            );

            expect(screen.getByPlaceholderText(
                'This channel is read-only. Only members with permission can post here. (encrypted)',
            )).toBeInTheDocument();
        });
    });

    describe('out of office notice', () => {
        const dmChannelId = 'dm_channel_id';
        const teammateId = 'teammate_user_id';

        function utcDate(daysFromToday: number) {
            const date = new Date();
            date.setUTCDate(date.getUTCDate() + daysFromToday);
            return date.toISOString().slice(0, 10);
        }

        const activeTimeOff = JSON.stringify({start_date: utcDate(-2), end_date: utcDate(3), backup_user_id: 'backup_user_id', note: ''});

        function dmState({timeOff = activeTimeOff, status = 'dnd'}: {timeOff?: string; status?: string} = {}) {
            return mergeObjects(initialState, {
                entities: {
                    general: {
                        config: {TeammateNameDisplay: 'full_name'},
                    },
                    channels: {
                        channels: {
                            [dmChannelId]: TestHelper.getChannelMock({
                                id: dmChannelId,
                                team_id: '',
                                type: Constants.DM_CHANNEL,
                                name: `${currentUserId}__${teammateId}`,
                            }),
                        },
                        stats: {
                            [dmChannelId]: {member_count: 2},
                        },
                        roles: {
                            [dmChannelId]: new Set(['channel_roles']),
                        },
                    },
                    users: {
                        profiles: {
                            current_user_id: TestHelper.getUserMock({
                                id: currentUserId,
                                roles: 'user_roles',
                                timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: 'UTC'},
                            }),
                            [teammateId]: TestHelper.getUserMock({
                                id: teammateId,
                                username: 'alex',
                                first_name: 'Alex',
                                last_name: 'Rivera',
                                props: timeOff ? {timeOff} : {},
                            }),
                            backup_user_id: TestHelper.getUserMock({id: 'backup_user_id', username: 'jordan'}),
                        },
                        statuses: {
                            [teammateId]: status,
                        },
                    },
                },
            });
        }

        it('shows only the out of office notice when the DM teammate is also set to Do Not Disturb', () => {
            const {container} = renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                    channelId={dmChannelId}
                />,
                dmState(),
            );

            expect(container.querySelector('.OutOfOfficeWarning')).toHaveTextContent(/^Alex Rivera is out of office until .+\. Backup: @jordan$/);
            expect(container.querySelector('.DoNotDisturbWarning')).not.toBeInTheDocument();
            expect(screen.queryByText('Do Not Disturb')).not.toBeInTheDocument();
        });

        it('shows the out of office notice above the message box', () => {
            const {container} = renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                    channelId={dmChannelId}
                />,
                dmState({status: 'online'}),
            );

            const notice = container.querySelector('.OutOfOfficeWarning');
            const editor = container.querySelector('.AdvancedTextEditor');
            expect(notice).toBeInTheDocument();
            expect(editor).toBeInTheDocument();
            expect(notice!.compareDocumentPosition(editor!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it('still shows the Do Not Disturb notice when the DM teammate has no time off', () => {
            const {container} = renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                    channelId={dmChannelId}
                />,
                dmState({timeOff: ''}),
            );

            expect(container.querySelector('.DoNotDisturbWarning')).toBeInTheDocument();
            expect(container.querySelector('.OutOfOfficeWarning')).not.toBeInTheDocument();
        });

        it('shows no out of office notice in a channel', () => {
            const {container} = renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                />,
                dmState(),
            );

            expect(container.querySelector('.OutOfOfficeWarning')).not.toBeInTheDocument();
        });

        it('sends the message normally while the out of office notice is shown', async () => {
            const {container} = renderWithContext(
                <AdvancedTextEditor
                    {...baseProps}
                    channelId={dmChannelId}
                />,
                dmState(),
            );
            expect(container.querySelector('.OutOfOfficeWarning')).toBeInTheDocument();

            const textbox = screen.getByRole('textbox');
            await userEvent.type(textbox, 'Are you around?');
            await userEvent.click(screen.getByTestId('SendMessageButton'));

            expect(mockedOnSubmit).toHaveBeenCalledTimes(1);
            expect(mockedOnSubmit.mock.calls[0][0]).toMatchObject({channelId: dmChannelId, message: 'Are you around?'});
        });
    });
});
