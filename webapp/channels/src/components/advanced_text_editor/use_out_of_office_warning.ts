// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

export type OutOfOfficeWarningInfo = {
    displayName: string;
    endDate: string;
    backupUsername?: string;
};

export default function useOutOfOfficeWarning(channelId: string): OutOfOfficeWarningInfo | undefined {
    return undefined;
}
