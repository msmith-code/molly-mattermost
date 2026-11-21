// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React, {useCallback, useState} from 'react';
import type {ChangeEvent, KeyboardEvent} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import {useDispatch, useSelector} from 'react-redux';

import {GenericModal} from '@mattermost/components';

import {setMyTimeOff} from 'mattermost-redux/actions/time_off';
import {getCurrentTimezone} from 'mattermost-redux/selectors/entities/timezone';
import {getCurrentUser} from 'mattermost-redux/selectors/entities/users';

import Constants from 'utils/constants';
import {isKeyPressed} from 'utils/keyboard';
import {countNoteCodePoints, getLocalDateString, getUserTimeOff, NOTE_MAX_CODE_POINTS} from 'utils/time_off';

import TimeOffBackupSelect from './time_off_backup_select';
import {getTimeOffFormErrors} from './time_off_form';
import type {TimeOffFormErrors} from './time_off_form';

import './time_off_modal.scss';

export type Props = {
    onExited: () => void;
};

const START_ID = 'timeOffStartDate';
const END_ID = 'timeOffEndDate';
const BACKUP_ID = 'timeOffBackup';
const NOTE_ID = 'timeOffNote';

// The server's backup rejections (invalid, self, unavailable) share this id prefix.
const BACKUP_ERROR_PREFIX = 'api.user.time_off.backup_';

export default function TimeOffModal({onExited}: Props) {
    const dispatch = useDispatch();
    const {formatMessage} = useIntl();
    const currentUser = useSelector(getCurrentUser);
    const timezone = useSelector(getCurrentTimezone);

    // "Today" in the user's timezone, as the account menu reads it. The form validates against it too.
    const today = getLocalDateString(new Date(), timezone);

    // Pre-fills only a window that hasn't ended, matching what the account menu shows as set.
    // Read once, so a websocket update while the modal is open doesn't overwrite the user's edits.
    const [initial] = useState(() => {
        const timeOff = getUserTimeOff(currentUser);
        return timeOff && timeOff.end_date >= today ? timeOff : undefined;
    });

    const [show, setShow] = useState(true);
    const [startDate, setStartDate] = useState(initial?.start_date ?? '');
    const [endDate, setEndDate] = useState(initial?.end_date ?? '');
    const [backupUserId, setBackupUserId] = useState(initial?.backup_user_id ?? '');
    const [note, setNote] = useState(initial?.note ?? '');
    const [touched, setTouched] = useState({start: false, end: false});
    const [saving, setSaving] = useState(false);
    const [serverError, setServerError] = useState('');
    const [backupError, setBackupError] = useState('');

    const errors = getTimeOffFormErrors({start_date: startDate, end_date: endDate, note}, today);
    const isValid = Object.keys(errors).length === 0;

    // "Required" waits until the field has been touched, so a new form doesn't open covered in errors.
    const shownErrors: TimeOffFormErrors = {...errors};
    if (errors.start_date === 'required' && !touched.start) {
        delete shownErrors.start_date;
    }
    if (errors.end_date === 'required' && !touched.end) {
        delete shownErrors.end_date;
    }

    const handleStartChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
        setStartDate(e.target.value);
        setTouched((t) => ({...t, start: true}));
    }, []);
    const handleEndChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
        setEndDate(e.target.value);
        setTouched((t) => ({...t, end: true}));
    }, []);
    const handleStartBlur = useCallback(() => setTouched((t) => ({...t, start: true})), []);
    const handleEndBlur = useCallback(() => setTouched((t) => ({...t, end: true})), []);
    const handleNoteChange = useCallback((e: ChangeEvent<HTMLInputElement>) => setNote(e.target.value), []);
    const handleBackupChange = useCallback((userId: string) => {
        setBackupUserId(userId);
        setBackupError('');
    }, []);

    const handleSave = useCallback(async () => {
        if (!isValid || saving) {
            return;
        }
        setSaving(true);
        setServerError('');
        setBackupError('');
        const result = await dispatch(setMyTimeOff({start_date: startDate, end_date: endDate, backup_user_id: backupUserId, note}));
        if (result.error) {
            setSaving(false);
            const message = result.error.message || formatMessage({id: 'time_off_modal.save_failed', defaultMessage: 'Your time off couldn\'t be saved. Try again.'});
            if (result.error.server_error_id?.startsWith(BACKUP_ERROR_PREFIX)) {
                setBackupError(message);
            } else {
                setServerError(message);
            }
            return;
        }
        setShow(false);
    }, [dispatch, formatMessage, isValid, saving, startDate, endDate, backupUserId, note]);

    const handleHide = useCallback(() => setShow(false), []);

    // react-overlays closes the modal only for a keydown whose keyCode is 27, so this also closes it
    // for an Escape that sets only `key`, as synthetic events do. The backup select stops the Escape
    // that closes its own menu before it reaches here or the document.
    // Enter saves from the date and note fields only: in the backup search it picks an option, and on
    // a button it presses that button.
    const handleKeydown = useCallback((event?: KeyboardEvent<HTMLDivElement>) => {
        if (!event) {
            return;
        }
        if (isKeyPressed(event, Constants.KeyCodes.ESCAPE)) {
            setShow(false);
            return;
        }
        const target = event.target as HTMLElement;
        if (isKeyPressed(event, Constants.KeyCodes.ENTER) && !event.defaultPrevented && target.tagName === 'INPUT' && !target.closest('.TimeOffModal__backup')) {
            event.preventDefault();
            handleSave();
        }
    }, [handleSave]);

    const startErrorId = shownErrors.start_date ? `${START_ID}Error` : undefined;
    const endErrorId = shownErrors.end_date ? `${END_ID}Error` : undefined;
    const backupErrorId = backupError ? `${BACKUP_ID}Error` : undefined;
    const noteCounterId = `${NOTE_ID}Counter`;
    const noteErrorId = shownErrors.note ? `${NOTE_ID}Error` : undefined;

    return (
        <GenericModal
            id='timeOffModal'
            className='TimeOffModal'
            compassDesign={true}
            show={show}
            onHide={handleHide}
            onExited={onExited}
            handleKeydown={handleKeydown}
            modalHeaderText={
                <FormattedMessage
                    id='time_off_modal.title'
                    defaultMessage='Set time off'
                />
            }
            handleCancel={handleHide}
            handleConfirm={handleSave}
            confirmButtonText={
                <FormattedMessage
                    id='time_off_modal.save'
                    defaultMessage='Save'
                />
            }
            isConfirmDisabled={!isValid || saving}
            autoCloseOnConfirmButton={false}
            errorText={serverError}
        >
            <div className='TimeOffModal__body'>
                <div className='TimeOffModal__dates'>
                    <div className='TimeOffModal__field'>
                        <label htmlFor={START_ID}>
                            <FormattedMessage
                                id='time_off_modal.start_date.label'
                                defaultMessage='Start date'
                            />
                        </label>
                        <input
                            id={START_ID}
                            className='form-control'
                            type='date'
                            value={startDate}
                            onChange={handleStartChange}
                            onBlur={handleStartBlur}
                            aria-invalid={Boolean(shownErrors.start_date)}
                            aria-describedby={startErrorId}
                            autoFocus={true}
                        />
                        {shownErrors.start_date && (
                            <div
                                id={startErrorId}
                                className='TimeOffModal__error'
                            >
                                <FormattedMessage
                                    id='time_off_modal.start_date.required'
                                    defaultMessage='Choose a start date.'
                                />
                            </div>
                        )}
                    </div>
                    <div className='TimeOffModal__field'>
                        <label htmlFor={END_ID}>
                            <FormattedMessage
                                id='time_off_modal.end_date.label'
                                defaultMessage='End date'
                            />
                        </label>
                        <input
                            id={END_ID}
                            className='form-control'
                            type='date'
                            value={endDate}
                            min={startDate || undefined}
                            onChange={handleEndChange}
                            onBlur={handleEndBlur}
                            aria-invalid={Boolean(shownErrors.end_date)}
                            aria-describedby={endErrorId}
                        />
                        {shownErrors.end_date && (
                            <div
                                id={endErrorId}
                                className='TimeOffModal__error'
                            >
                                <EndDateError error={shownErrors.end_date}/>
                            </div>
                        )}
                    </div>
                </div>
                <div className='TimeOffModal__field'>
                    <label htmlFor={BACKUP_ID}>
                        <FormattedMessage
                            id='time_off_modal.backup.label'
                            defaultMessage='Backup (optional)'
                        />
                    </label>
                    <TimeOffBackupSelect
                        inputId={BACKUP_ID}
                        value={backupUserId}
                        onChange={handleBackupChange}
                        describedBy={backupErrorId}
                        invalid={Boolean(backupError)}
                    />
                    {backupError && (
                        <div
                            id={backupErrorId}
                            className='TimeOffModal__error'
                        >
                            {backupError}
                        </div>
                    )}
                </div>
                <div className='TimeOffModal__field'>
                    <label htmlFor={NOTE_ID}>
                        <FormattedMessage
                            id='time_off_modal.note.label'
                            defaultMessage='Note (optional)'
                        />
                    </label>
                    <input
                        id={NOTE_ID}
                        className='form-control'
                        type='text'
                        value={note}
                        onChange={handleNoteChange}
                        placeholder={formatMessage({id: 'time_off_modal.note.placeholder', defaultMessage: 'For example, "Family trip"'})}
                        aria-invalid={Boolean(shownErrors.note)}
                        aria-describedby={[noteCounterId, noteErrorId].filter(Boolean).join(' ')}
                    />
                    <div className='TimeOffModal__noteFooter'>
                        {shownErrors.note ? (
                            <div
                                id={noteErrorId}
                                className='TimeOffModal__error'
                            >
                                <FormattedMessage
                                    id='time_off_modal.note.too_long'
                                    defaultMessage='The note can be at most 100 characters.'
                                />
                            </div>
                        ) : <span/>}
                        <div
                            id={noteCounterId}
                            className='TimeOffModal__counter'
                        >
                            <FormattedMessage
                                id='time_off_modal.note.counter'
                                defaultMessage='{count}/{max}'
                                values={{count: countNoteCodePoints(note), max: NOTE_MAX_CODE_POINTS}}
                            />

                        </div>
                    </div>
                </div>
            </div>
        </GenericModal>
    );
}

function EndDateError({error}: {error: NonNullable<TimeOffFormErrors['end_date']>}) {
    switch (error) {
    case 'before_start':
        return (
            <FormattedMessage
                id='time_off_modal.end_date.before_start'
                defaultMessage="The end date can't be before the start date."
            />
        );
    case 'too_long':
        return (
            <FormattedMessage
                id='time_off_modal.end_date.too_long'
                defaultMessage='Time off can be at most 365 days.'
            />
        );
    case 'in_past':
        return (
            <FormattedMessage
                id='time_off_modal.end_date.in_past'
                defaultMessage="The end date can't be in the past."
            />
        );
    default:
        return (
            <FormattedMessage
                id='time_off_modal.end_date.required'
                defaultMessage='Choose an end date.'
            />
        );
    }
}
