// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import configureStore from 'store';

const store = configureStore();

// Export the store to simplify debugging in production environments. This is not a supported API,
// and should not be relied upon by plugins.
(window as any).store = store;

export default store;
