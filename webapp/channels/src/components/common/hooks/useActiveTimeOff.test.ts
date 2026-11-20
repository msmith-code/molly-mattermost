// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import nock from 'nock';
import * as ReactRedux from 'react-redux';

import type {TimeOff, UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {UserTypes} from 'mattermost-redux/action_types';
import {Client4} from 'mattermost-redux/client';
import {getUser} from 'mattermost-redux/selectors/entities/users';

import store from 'stores/redux_store';

import {act, renderHookWithContext, waitFor} from 'tests/react_testing_utils';
import {TestHelper} from 'utils/test_helper';
import {getUserTimeOff} from 'utils/time_off';

import type {GlobalState} from 'types/store';

import {useActiveTimeOff} from './useActiveTimeOff';

const BACKUP_ID = 'jordanbackupid000000000000';

const familyTrip: TimeOff = {
    start_date: '2026-12-21',
    end_date: '2026-12-28',
    backup_user_id: BACKUP_ID,
    note: 'Family trip',
};

const backup = TestHelper.getUserMock({id: BACKUP_ID, username: 'jordan'});

function personOut(timeOff: TimeOff | string, override: Partial<UserProfile> = {}) {
    return TestHelper.getUserMock({
        id: 'alexuserid0000000000000000',
        username: 'alex',
        props: {timeOff: typeof timeOff === 'string' ? timeOff : JSON.stringify(timeOff)},
        ...override,
    });
}

function inZone(timezone: string): Partial<UserProfile> {
    return {timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: timezone}};
}

function stateWith(users: UserProfile[], viewer: Partial<UserProfile> = {}): DeepPartial<GlobalState> {
    const currentUser = TestHelper.getUserMock({id: 'vieweruserid00000000000000', ...viewer});

    return {
        entities: {
            general: {
                config: {EnableUserStatuses: 'false'},
            },
            users: {
                currentUserId: currentUser.id,
                profiles: Object.fromEntries([currentUser, ...users].map((user) => [user.id, user])),
            },
        },
    };
}

function renderActiveTimeOff(person: UserProfile, state: DeepPartial<GlobalState>) {
    return renderHookWithContext(() => useActiveTimeOff(person), state).result;
}

describe('useActiveTimeOff', () => {
    beforeAll(() => {
        jest.useFakeTimers({advanceTimers: true});
        Client4.setUrl('http://localhost:8065');
    });

    beforeEach(() => {
        jest.setSystemTime(new Date('2026-12-24T17:00:00Z'));
    });

    afterEach(() => {
        nock.cleanAll();
    });

    afterAll(() => {
        jest.useRealTimers();
    });

    test('returns the window, the end date for the viewer, and the backup while time off is active', () => {
        const alex = personOut(familyTrip);

        const result = renderActiveTimeOff(alex, stateWith([alex, backup]));

        expect(result.current).toEqual({
            timeOff: familyTrip,
            endDate: 'Mon, Dec 28',
            backup,
        });
    });

    test('returns undefined when the user has no time off', () => {
        const alex = TestHelper.getUserMock({id: 'alexuserid0000000000000000'});

        expect(renderActiveTimeOff(alex, stateWith([alex])).current).toBeUndefined();
    });

    test('returns undefined for a malformed window', () => {
        const malformed = [
            '{"start_date": "2026-12-21"',
            JSON.stringify({...familyTrip, start_date: '2026-02-30'}),
        ];

        for (const value of malformed) {
            const alex = personOut(value);
            expect(renderActiveTimeOff(alex, stateWith([alex, backup])).current).toBeUndefined();
        }
    });

    test('returns undefined before the window starts and after it ends', () => {
        const alex = personOut(familyTrip);
        expect(getUserTimeOff(alex)).toEqual(familyTrip);

        for (const now of ['2026-12-20T12:00:00Z', '2026-12-29T12:00:00Z']) {
            jest.setSystemTime(new Date(now));
            expect(renderActiveTimeOff(alex, stateWith([alex, backup])).current).toBeUndefined();
        }
    });

    test('is active on the first and the last day', () => {
        const alex = personOut(familyTrip);

        for (const now of ['2026-12-21T12:00:00Z', '2026-12-28T12:00:00Z']) {
            jest.setSystemTime(new Date(now));
            expect(renderActiveTimeOff(alex, stateWith([alex, backup])).current?.timeOff).toEqual(familyTrip);
        }
    });

    test('decides today in the time zone of the viewer, not the browser or the person', () => {
        // At 05:00 UTC on Dec 21 it is still Dec 20 in Los Angeles and already Dec 21 in Tokyo.
        jest.setSystemTime(new Date('2026-12-21T05:00:00Z'));
        const alex = personOut(familyTrip);
        const alexInTokyo = personOut(familyTrip, inZone('Asia/Tokyo'));

        expect(renderActiveTimeOff(alex, stateWith([alex, backup], inZone('America/Los_Angeles'))).current).toBeUndefined();
        expect(renderActiveTimeOff(alex, stateWith([alex, backup], inZone('Asia/Tokyo'))).current?.endDate).toBe('Mon, Dec 28');
        expect(renderActiveTimeOff(alexInTokyo, stateWith([alexInTokyo, backup], inZone('America/Los_Angeles'))).current).toBeUndefined();
    });

    test('keeps the last day for a viewer west of UTC', () => {
        // At 03:00 UTC on Dec 29 it is still Dec 28 in Los Angeles.
        jest.setSystemTime(new Date('2026-12-29T03:00:00Z'));
        const alex = personOut(familyTrip);

        expect(renderActiveTimeOff(alex, stateWith([alex, backup], inZone('America/Los_Angeles'))).current?.endDate).toBe('Mon, Dec 28');
        expect(renderActiveTimeOff(alex, stateWith([alex, backup], inZone('UTC'))).current).toBeUndefined();
    });

    test('formats the end date in the locale of the viewer, with the year when it is not this year', () => {
        const alex = personOut(familyTrip);
        const alexIntoNextYear = personOut({...familyTrip, end_date: '2027-01-04'});

        expect(renderActiveTimeOff(alex, stateWith([alex, backup], {locale: 'de'})).current?.endDate).toBe('Mo., 28. Dez.');
        expect(renderActiveTimeOff(alexIntoNextYear, stateWith([alexIntoNextYear, backup])).current?.endDate).toBe('Mon, Jan 4, 2027');
    });

    test('decides whether to add the year from the date of the viewer, not the browser', () => {
        // At 03:00 UTC on Jan 1, 2027 it is still Dec 31, 2026 in Los Angeles.
        jest.setSystemTime(new Date('2027-01-01T03:00:00Z'));
        const alex = personOut({...familyTrip, start_date: '2026-12-30', end_date: '2027-01-02'});

        expect(renderActiveTimeOff(alex, stateWith([alex, backup], inZone('America/Los_Angeles'))).current?.endDate).toBe('Sat, Jan 2, 2027');
        expect(renderActiveTimeOff(alex, stateWith([alex, backup], inZone('UTC'))).current?.endDate).toBe('Sat, Jan 2');
    });

    describe('backup', () => {
        test('leaves out a backup who is deactivated or a bot', () => {
            const alex = personOut(familyTrip);

            for (const override of [{delete_at: 1765000000000}, {is_bot: true}]) {
                const result = renderActiveTimeOff(alex, stateWith([alex, {...backup, ...override}]));

                expect(result.current?.timeOff).toEqual(familyTrip);
                expect(result.current?.backup).toBeUndefined();
            }
        });

        test('fetches a backup who is not loaded yet and leaves it out until it arrives', async () => {
            const request = nock(Client4.getBaseRoute()).
                post('/users/ids', [BACKUP_ID]).
                reply(200, [backup]);
            const alex = personOut(familyTrip);

            const result = renderActiveTimeOff(alex, stateWith([alex]));

            expect(result.current?.timeOff).toEqual(familyTrip);
            expect(result.current?.backup).toBeUndefined();

            await waitFor(() => {
                expect(request.isDone()).toBe(true);
                expect(result.current?.backup).toEqual(backup);
            });
        });

        test('leaves out a backup the server does not return', async () => {
            const request = nock(Client4.getBaseRoute()).
                post('/users/ids', [BACKUP_ID]).
                reply(200, []);
            const alex = personOut(familyTrip);

            const result = renderActiveTimeOff(alex, stateWith([alex]));

            await waitFor(() => {
                expect(request.isDone()).toBe(true);
            });
            expect(result.current?.timeOff).toEqual(familyTrip);
            expect(result.current?.backup).toBeUndefined();
        });
    });

    describe('with a fake dispatch', () => {
        const dispatchMock = jest.fn();

        beforeEach(() => {
            jest.spyOn(ReactRedux, 'useDispatch').mockImplementation(() => dispatchMock);
            dispatchMock.mockClear();
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        test('requests a backup who is not loaded while time off is active', () => {
            const alex = personOut(familyTrip);

            renderActiveTimeOff(alex, stateWith([alex]));

            expect(dispatchMock).toHaveBeenCalledTimes(1);
        });

        test('does not request the backup while time off is not active', () => {
            jest.setSystemTime(new Date('2027-01-05T12:00:00Z'));
            const alex = personOut(familyTrip);
            expect(getUserTimeOff(alex)?.backup_user_id).toBe(BACKUP_ID);

            renderActiveTimeOff(alex, stateWith([alex]));

            expect(dispatchMock).not.toHaveBeenCalled();
        });

        test('does not request a backup when none is set', () => {
            const alex = personOut({...familyTrip, backup_user_id: ''});

            const result = renderActiveTimeOff(alex, stateWith([alex]));

            expect(result.current?.timeOff.backup_user_id).toBe('');
            expect(dispatchMock).not.toHaveBeenCalled();
        });

        test('does not request the backup again when it renders again with the same window', () => {
            let alex = personOut(familyTrip);
            let renders = 0;
            const {rerender} = renderHookWithContext(() => {
                renders += 1;
                return useActiveTimeOff(alex);
            }, stateWith([alex]));
            expect(dispatchMock).toHaveBeenCalledTimes(1);

            const rendersBefore = renders;
            alex = {...alex};
            rerender();

            expect(renders).toBeGreaterThan(rendersBefore);
            expect(dispatchMock).toHaveBeenCalledTimes(1);
        });

        test('does not request the backup again when user_updated brings the same window', () => {
            const alex = personOut(familyTrip);
            const {result} = renderHookWithContext(() => {
                const owner = ReactRedux.useSelector((state: GlobalState) => getUser(state, alex.id));
                return {owner, activeTimeOff: useActiveTimeOff(owner)};
            }, stateWith([alex]));
            expect(dispatchMock).toHaveBeenCalledTimes(1);

            // For another user, handleUserUpdatedEvent dispatches RECEIVED_PROFILE with the user from the event.
            act(() => {
                store.dispatch({type: UserTypes.RECEIVED_PROFILE, data: {...alex, position: 'Team lead'}});
            });

            expect(result.current.owner.position).toBe('Team lead');
            expect(result.current.activeTimeOff?.timeOff).toEqual(familyTrip);
            expect(dispatchMock).toHaveBeenCalledTimes(1);
        });
    });
});
