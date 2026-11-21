// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React, {useCallback, useEffect, useMemo, useState} from 'react';
import type {KeyboardEvent} from 'react';
import {useIntl} from 'react-intl';
import {useDispatch, useSelector} from 'react-redux';
import {components} from 'react-select';
import type {InputProps, SingleValue, StylesConfig} from 'react-select';
import AsyncSelect from 'react-select/async';

import type {UserProfile} from '@mattermost/types/users';

import {debounce} from 'mattermost-redux/actions/helpers';
import {getMissingProfilesByIds, searchProfiles} from 'mattermost-redux/actions/users';
import {getTeammateNameDisplaySetting} from 'mattermost-redux/selectors/entities/preferences';
import {getCurrentTeamId} from 'mattermost-redux/selectors/entities/teams';
import {getCurrentUserId, getUser} from 'mattermost-redux/selectors/entities/users';
import {displayUsername} from 'mattermost-redux/utils/user_utils';

import type {GlobalState} from 'types/store';

type Option = {
    value: string;
    label: string;
};

type Props = {
    inputId: string;
    value: string;
    onChange: (userId: string) => void;
    describedBy?: string;
    invalid?: boolean;
};

// react-select sets the input's aria-describedby itself and drops the one it's given, so this
// input adds the field's description to react-select's own.
function DescribedInput(props: InputProps<Option, false>) {
    const fieldDescribedBy = (props.selectProps as {'aria-describedby'?: string})['aria-describedby'];
    const describedBy = [props['aria-describedby'], fieldDescribedBy].filter(Boolean).join(' ') || undefined;
    return (
        <components.Input
            {...props}
            aria-describedby={describedBy}
        />
    );
}

const selectComponents = {Input: DescribedInput};

const styles = {
    menuPortal: (provided) => ({
        ...provided,
        zIndex: 9999,
    }),
} satisfies StylesConfig<Option, false>;

function toOption(user: UserProfile, teammateNameDisplay: string): Option {
    const displayName = displayUsername(user, teammateNameDisplay, false);
    return {
        value: user.id,
        label: displayName === user.username ? `@${user.username}` : `${displayName} (@${user.username})`,
    };
}

// Searches people on the current team for the time off backup. The current user, bots and
// deactivated users are left out, since the server would reject them.
export default function TimeOffBackupSelect({inputId, value, onChange, describedBy, invalid}: Props) {
    const dispatch = useDispatch();
    const {formatMessage} = useIntl();
    const currentUserId = useSelector(getCurrentUserId);
    const currentTeamId = useSelector(getCurrentTeamId);
    const teammateNameDisplay = useSelector(getTeammateNameDisplaySetting);
    const selectedUser = useSelector((state: GlobalState) => (value ? getUser(state, value) : undefined));

    useEffect(() => {
        if (value && !selectedUser) {
            dispatch(getMissingProfilesByIds([value]));
        }
    }, [dispatch, value, selectedUser]);

    const loadOptions = useMemo(() => debounce(async (term: string, callback: (options: Option[]) => void) => {
        const options: Record<string, unknown> = {allow_inactive: false};
        if (currentTeamId) {
            options.team_id = currentTeamId;
        }
        const {data} = await dispatch(searchProfiles(term, options));
        const users = (data ?? []).filter((user) => user.id !== currentUserId && !user.is_bot && user.delete_at === 0);
        callback(users.map((user) => toOption(user, teammateNameDisplay)));
    }, 200), [dispatch, currentTeamId, currentUserId, teammateNameDisplay]);

    const handleChange = useCallback((option: SingleValue<Option>) => {
        onChange(option?.value ?? '');
    }, [onChange]);

    // The modal closes on any Escape that reaches `document` (react-overlays listens there for
    // keyCode 27 and ignores defaultPrevented), so an Escape that only closes this menu stops here.
    const [menuOpen, setMenuOpen] = useState(false);
    const handleMenuOpen = useCallback(() => setMenuOpen(true), []);
    const handleMenuClose = useCallback(() => setMenuOpen(false), []);
    const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
        if (menuOpen && event.key === 'Escape') {
            event.stopPropagation();
        }
    }, [menuOpen]);

    let selected: Option | null = null;
    if (value && selectedUser) {
        selected = toOption(selectedUser, teammateNameDisplay);
    }

    return (
        <AsyncSelect<Option, false>
            inputId={inputId}
            className='react-select TimeOffModal__backup'
            classNamePrefix='react-select'
            aria-describedby={describedBy}
            aria-invalid={invalid}
            components={selectComponents}
            isClearable={true}
            cacheOptions={true}
            filterOption={null}
            loadOptions={loadOptions}
            value={selected}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onMenuOpen={handleMenuOpen}
            onMenuClose={handleMenuClose}
            menuPortalTarget={document.body}
            styles={styles}
            placeholder={formatMessage({id: 'time_off_modal.backup.placeholder', defaultMessage: 'Search for a teammate'})}
            noOptionsMessage={({inputValue}) => (inputValue ? formatMessage({id: 'time_off_modal.backup.no_results', defaultMessage: 'No people found'}) : null)}
            loadingMessage={() => formatMessage({id: 'time_off_modal.backup.loading', defaultMessage: 'Searching…'})}
        />
    );
}
