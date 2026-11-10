// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';
import {Router, useLocation as useV5Location} from 'react-router-dom';
import {Link, Navigate, Route, Routes, useLocation, useNavigate} from 'react-router-dom-v5-compat';

import {act, render, screen} from 'tests/react_testing_utils';

import CompatRouter from './compat_router';

function renderWithRouters(ui: React.ReactElement, history = createMemoryHistory({initialEntries: ['/start']})) {
    render(
        <Router history={history}>
            <CompatRouter history={history}>
                {ui}
            </CompatRouter>
        </Router>,
    );

    return history;
}

describe('CompatRouter', () => {
    test('should keep v5 and v6 locations in sync with the shared history', () => {
        const LocationReporter = () => {
            const v5Location = useV5Location();
            const v6Location = useLocation();

            return <div>{`${v5Location.pathname}|${v6Location.pathname}${v6Location.search}`}</div>;
        };

        const history = renderWithRouters(<LocationReporter/>);
        expect(screen.getByText('/start|/start')).toBeInTheDocument();

        act(() => {
            history.push('/team/channels/town-square?foo=bar');
        });

        expect(screen.getByText('/team/channels/town-square|/team/channels/town-square?foo=bar')).toBeInTheDocument();
    });

    test('should never render v5 and v6 locations out of sync with a legacy root', () => {
        const history = createMemoryHistory({initialEntries: ['/start']});
        const mismatches: string[] = [];

        const LocationReporter = () => {
            const v5Location = useV5Location();
            const v6Location = useLocation();

            if (v5Location.search !== v6Location.search) {
                mismatches.push(`${v5Location.search}|${v6Location.search}`);
            }

            return null;
        };

        render(
            <Router history={history}>
                <CompatRouter history={history}>
                    <LocationReporter/>
                </CompatRouter>
            </Router>,
            {legacyRoot: true},
        );

        history.push('/start/confirm?type=commands&id=abc');

        expect(mismatches).toEqual([]);

        // The app intentionally renders with ReactDOM.render, so its deprecation warning is expected here.
        expect(console.error).toHaveBeenCalledTimes(1);
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('ReactDOM.render is no longer supported'));
        jest.mocked(console.error).mockClear();
    });

    test('should pass string paths including the query and hash to history.push', () => {
        const history = createMemoryHistory({initialEntries: ['/start']});
        const push = jest.spyOn(history, 'push');

        const Navigator = () => {
            const navigate = useNavigate();
            return (
                <button onClick={() => navigate({pathname: '/error', search: '?type=team_not_found', hash: '#top'}, {state: {from: 'test'}})}>
                    {'go'}
                </button>
            );
        };

        renderWithRouters(<Navigator/>, history);

        act(() => {
            screen.getByText('go').click();
        });

        expect(push).toHaveBeenCalledWith('/error?type=team_not_found#top', {from: 'test'});
        expect(history.location.pathname).toBe('/error');
        expect(history.location.search).toBe('?type=team_not_found');
    });

    test('should use history.replace for replace navigation and Navigate', () => {
        const history = createMemoryHistory({initialEntries: ['/start']});
        const replace = jest.spyOn(history, 'replace');

        renderWithRouters(
            <Routes>
                <Route
                    path='/start'
                    element={
                        <Navigate
                            to='/login?redirect_to=%2Fstart'
                            replace={true}
                        />
                    }
                />
                <Route
                    path='/login'
                    element={<div>{'login'}</div>}
                />
            </Routes>,
            history,
        );

        expect(replace).toHaveBeenCalledWith('/login?redirect_to=%2Fstart', undefined);
        expect(screen.getByText('login')).toBeInTheDocument();
        expect(history.length).toBe(1);
    });

    test('should support going back through the shared history', () => {
        const history = createMemoryHistory({initialEntries: ['/one', '/two'], initialIndex: 1});

        const Back = () => {
            const navigate = useNavigate();
            return <button onClick={() => navigate(-1)}>{'back'}</button>;
        };

        renderWithRouters(<Back/>, history);

        act(() => {
            screen.getByText('back').click();
        });

        expect(history.location.pathname).toBe('/one');
    });

    test('should render v6 links with hrefs from the shared history', () => {
        renderWithRouters(<Link to='/team/drafts?tab=scheduled'>{'drafts'}</Link>);

        expect(screen.getByText('drafts')).toHaveAttribute('href', '/team/drafts?tab=scheduled');
    });
});
