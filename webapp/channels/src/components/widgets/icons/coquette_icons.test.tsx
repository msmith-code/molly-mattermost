// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import {render, screen} from 'tests/react_testing_utils';

import {
    CoquetteBowIcon,
    CoquetteHeartIcon,
    CoquetteRibbonIcon,
    CoquetteSparklesIcon,
} from './coquette_icons';

describe('components/widgets/icons/coquette_icons', () => {
    it('renders CoquetteBowIcon with decorative defaults and custom size', () => {
        render(
            <CoquetteBowIcon
                size={20}
                data-testid='bow-icon'
            />,
        );

        const svg = screen.getByTestId('bow-icon');
        expect(svg).toBeInTheDocument();
        expect(svg).toHaveAttribute('width', '20');
        expect(svg).toHaveAttribute('height', '20');
        expect(svg).toHaveAttribute('aria-hidden', 'true');
    });

    it('renders CoquetteHeartIcon in both outline and filled states', () => {
        const {rerender} = render(
            <CoquetteHeartIcon
                filled={false}
                data-testid='heart-icon'
            />,
        );

        const outlinePath = screen.getByTestId('heart-icon').querySelector('path');
        expect(outlinePath).toHaveAttribute('fill', 'none');

        rerender(
            <CoquetteHeartIcon
                filled={true}
                data-testid='heart-icon'
            />,
        );

        const filledPath = screen.getByTestId('heart-icon').querySelector('path');
        expect(filledPath).toHaveAttribute('fill', 'currentColor');
    });

    it('renders CoquetteSparklesIcon and CoquetteRibbonIcon with accessible label when provided', () => {
        render(
            <>
                <CoquetteSparklesIcon aria-label='Coquette sparkles'/>
                <CoquetteRibbonIcon aria-label='Coquette ribbon'/>
            </>,
        );

        const sparkles = screen.getByRole('img', {name: 'Coquette sparkles'});
        expect(sparkles).toBeInTheDocument();
        expect(sparkles).not.toHaveAttribute('aria-hidden');

        const ribbon = screen.getByRole('img', {name: 'Coquette ribbon'});
        expect(ribbon).toBeInTheDocument();
        expect(ribbon).not.toHaveAttribute('aria-hidden');
    });
});
