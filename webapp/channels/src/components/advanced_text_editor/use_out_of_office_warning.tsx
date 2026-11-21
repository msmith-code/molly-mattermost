// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

export type OutOfOfficeWarningInfo = {
    endDate: string;
    backupUsername: string;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function useOutOfOfficeWarning(_channelId: string): OutOfOfficeWarningInfo | undefined {
    return {endDate: 'not-implemented', backupUsername: 'not-implemented'};
}
