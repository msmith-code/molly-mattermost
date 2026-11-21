// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {FormattedMessage} from 'react-intl';
import {useDispatch, useSelector} from 'react-redux';

import {CalendarOutlineIcon, CloseCircleOutlineIcon} from '@mattermost/compass-icons/components';

import {logError, LogErrorBarMode} from 'mattermost-redux/actions/errors';
import {removeMyTimeOff} from 'mattermost-redux/actions/time_off';
import {getCurrentTimezone} from 'mattermost-redux/selectors/entities/timezone';
import {getCurrentUser} from 'mattermost-redux/selectors/entities/users';

import {openModal} from 'actions/views/modals';
import {getCurrentLocale} from 'selectors/i18n';

import * as Menu from 'components/menu';
import TimeOffModal from 'components/time_off_modal';

import {ModalIdentifiers} from 'utils/constants';
import {formatTimeOffDate, getLocalDateString, getUserTimeOff} from 'utils/time_off';

export default function UserAccountTimeOffMenuItems() {
    const dispatch = useDispatch();
    const locale = useSelector(getCurrentLocale);
    const currentUser = useSelector(getCurrentUser);
    const timezone = useSelector(getCurrentTimezone);

    const timeOff = getUserTimeOff(currentUser);
    const today = getLocalDateString(new Date(), timezone);

    function openTimeOffModal() {
        dispatch(openModal({
            modalId: ModalIdentifiers.TIME_OFF,
            dialogType: TimeOffModal,
        }));
    }

    async function clearTimeOff() {
        const result = await dispatch(removeMyTimeOff());
        if (result.error) {
            dispatch(logError(result.error, {errorBarMode: LogErrorBarMode.Always}));
        }
    }

    // A window that has already ended counts as not set: readers decide from the dates.
    if (!timeOff || timeOff.end_date < today) {
        return (
            <Menu.Item
                id='userAccountMenu.setTimeOffMenuItem'
                leadingElement={
                    <CalendarOutlineIcon
                        size={18}
                        aria-hidden='true'
                    />
                }
                labels={
                    <span>
                        <FormattedMessage
                            id='userAccountMenu.setTimeOffMenuItem.label'
                            defaultMessage='Set time off'
                        />
                    </span>
                }
                aria-haspopup={true}
                onClick={openTimeOffModal}
            />
        );
    }

    return (
        <>
            <Menu.Item
                id='userAccountMenu.timeOffMenuItem'
                leadingElement={
                    <CalendarOutlineIcon
                        size={18}
                        aria-hidden='true'
                    />
                }
                labels={
                    <>
                        <span>
                            <FormattedMessage
                                id='userAccountMenu.timeOffMenuItem.primaryLabel'
                                defaultMessage='Out of office'
                            />
                        </span>
                        <span>
                            <FormattedMessage
                                id='userAccountMenu.timeOffMenuItem.secondaryLabel'
                                defaultMessage='Until {date}'
                                values={{date: formatTimeOffDate(timeOff.end_date, locale, today)}}
                            />
                        </span>
                    </>
                }
                aria-haspopup={true}
                onClick={openTimeOffModal}
            />
            <Menu.Item
                id='userAccountMenu.clearTimeOffMenuItem'
                leadingElement={
                    <CloseCircleOutlineIcon
                        size={18}
                        aria-hidden='true'
                    />
                }
                labels={
                    <span>
                        <FormattedMessage
                            id='userAccountMenu.clearTimeOffMenuItem.label'
                            defaultMessage='Clear time off'
                        />
                    </span>
                }
                onClick={clearTimeOff}
            />
        </>
    );
}
