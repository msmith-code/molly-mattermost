// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {AdminState} from './admin';
import type {Agent, LLMService} from './agents';
import type {AppsState} from './apps';
import type {Bot} from './bots';
import type {ChannelBookmarksState} from './channel_bookmarks';
import type {ChannelCategoriesState} from './channel_categories';
import type {ChannelsState} from './channels';
import type {CloudState, CloudUsage} from './cloud';
import type {ContentFlaggingState} from './content_flagging';
import type {EmojisState} from './emojis';
import type {FilesState} from './files';
import type {GeneralState} from './general';
import type {GroupsState} from './groups';
import type {HostedCustomerState} from './hosted_customer';
import type {IntegrationsState} from './integrations';
import type {JobsState} from './jobs';
import type {LimitsState} from './limits';
import type {PostsState} from './posts';
import type {PreferencesType} from './preferences';
import type {PropertiesState} from './properties';
import type {Recap} from './recaps';
import type {
    AdminRequestsStatuses, ChannelsRequestsStatuses,
    FilesRequestsStatuses, GeneralRequestsStatuses,
    PostsRequestsStatuses, RolesRequestsStatuses,
    TeamsRequestsStatuses, UsersRequestsStatuses,
} from './requests';
import type {Role} from './roles';
import type {ScheduledPostsState} from './schedule_post';
import type {SchemesState} from './schemes';
import type {SearchState} from './search';
import type {SharedChannelsState} from './shared_channels';
import type {TeamsState} from './teams';
import type {ThreadsState} from './threads';
import type {Typing} from './typing';
import type {UsersState} from './users';

export type GlobalState = {
    entities: {
        general: GeneralState;
        users: UsersState;
        limits: LimitsState;
        teams: TeamsState;
        channels: ChannelsState;
        channelBookmarks: ChannelBookmarksState;
        posts: PostsState;
        threads: ThreadsState;
        recaps: {
            byId: Record<string, Recap>;
            allIds: string[];
        };
        agents: {
            agents: Agent[];
            llmServices: LLMService[];
            agentsStatus: {available: boolean; reason?: string};
        };
        bots: {
            accounts: Record<string, Bot>;
        };
        preferences: {
            myPreferences: PreferencesType;
            userPreferences: {
                [userID: string]: PreferencesType;
            };
        };
        admin: AdminState;
        jobs: JobsState;
        search: SearchState;
        integrations: IntegrationsState;
        files: FilesState;
        emojis: EmojisState;
        typing: Typing;
        roles: {
            roles: {
                [x: string]: Role;
            };
            pending: Set<string>;
        };
        schemes: SchemesState;
        groups: GroupsState;
        channelCategories: ChannelCategoriesState;
        apps: AppsState;
        cloud: CloudState;
        hostedCustomer: HostedCustomerState;
        usage: CloudUsage;
        scheduledPosts: ScheduledPostsState;
        sharedChannels?: Partial<SharedChannelsState>;
        contentFlagging: ContentFlaggingState;
        properties: PropertiesState;
    };
    errors: any[];
    requests: {
        channels: ChannelsRequestsStatuses;
        general: GeneralRequestsStatuses;
        posts: PostsRequestsStatuses;
        teams: TeamsRequestsStatuses;
        users: UsersRequestsStatuses;
        admin: AdminRequestsStatuses;
        files: FilesRequestsStatuses;
        roles: RolesRequestsStatuses;
    };
    websocket: {
        connected: boolean;
        lastConnectAt: number;
        lastDisconnectAt: number;
        connectionId: string;
        serverHostname: string;
    };
};
