// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {History} from 'history';
import React, {useLayoutEffect, useMemo, useState} from 'react';
import {createPath, parsePath, Route, Router, Routes} from 'react-router-dom-v5-compat';
import type {Navigator, NavigationType, To} from 'react-router-dom-v5-compat';

type Props = {
    history: History;
    children: React.ReactNode;
};

function toPath(to: To) {
    return typeof to === 'string' ? to : createPath(to);
}

/**
 * Provides v6 routing context (useNavigate, useMatch, Routes, Navigate) on top of the shared v5 history so that
 * v5 and v6 APIs can coexist while the app still runs on react-router-dom@5.
 *
 * This follows CompatRouter from react-router-dom-v5-compat with two differences: the history is passed in
 * explicitly instead of being read with v5's useHistory, and push/replace always receive string paths because the
 * desktop push override in utils/browser_history only forwards the pathname of object locations.
 */
export default function CompatRouter({history, children}: Props) {
    const [state, setState] = useState(() => ({
        location: history.location,
        action: history.action,
    }));

    useLayoutEffect(() => history.listen((location, action) => setState({location, action})), [history]);

    const navigator = useMemo<Navigator>(() => ({
        createHref: (to) => history.createHref(typeof to === 'string' ? parsePath(to) : to),
        push: (to, navigationState) => history.push(toPath(to), navigationState),
        replace: (to, navigationState) => history.replace(toPath(to), navigationState),
        go: (delta) => history.go(delta),
    }), [history]);

    return (
        <Router
            location={state.location}
            navigationType={state.action as NavigationType}
            navigator={navigator}
        >
            <Routes>
                <Route
                    path='*'
                    element={children}
                />
            </Routes>
        </Router>
    );
}
