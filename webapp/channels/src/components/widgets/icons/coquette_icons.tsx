// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

export type CoquetteIconProps = {
    size?: number;
    className?: string;
    'aria-label'?: string;
    'data-testid'?: string;
};

export type CoquetteHeartIconProps = CoquetteIconProps & {
    filled?: boolean;
};

export function CoquetteBowIcon({
    size = 16,
    className = 'coquette-icon coquette-icon--bow',
    'aria-label': ariaLabel,
    'data-testid': dataTestId,
}: CoquetteIconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox='0 0 24 24'
            fill='none'
            xmlns='http://www.w3.org/2000/svg'
            className={className}
            aria-hidden={ariaLabel ? undefined : true}
            aria-label={ariaLabel}
            role={ariaLabel ? 'img' : undefined}
            data-testid={dataTestId}
        >
            <path
                d='M10.2 10.6C8.1 7.6 4.7 6.2 3.1 7.5C1.7 8.7 2.4 12.1 5 13.6C7 14.7 9.1 13.8 10.4 12.4'
                fill='currentColor'
                fillOpacity='0.28'
                stroke='currentColor'
                strokeWidth='1.7'
                strokeLinecap='round'
                strokeLinejoin='round'
            />
            <path
                d='M13.8 10.6C15.9 7.6 19.3 6.2 20.9 7.5C22.3 8.7 21.6 12.1 19 13.6C17 14.7 14.9 13.8 13.6 12.4'
                fill='currentColor'
                fillOpacity='0.28'
                stroke='currentColor'
                strokeWidth='1.7'
                strokeLinecap='round'
                strokeLinejoin='round'
            />
            <path
                d='M10.8 13.5C9.4 15.8 7.5 18 5.2 19.3'
                stroke='currentColor'
                strokeWidth='1.7'
                strokeLinecap='round'
            />
            <path
                d='M13.2 13.5C14.6 15.8 16.5 18 18.8 19.3'
                stroke='currentColor'
                strokeWidth='1.7'
                strokeLinecap='round'
            />
            <circle
                cx='12'
                cy='11.6'
                r='2.3'
                fill='currentColor'
            />
        </svg>
    );
}

export function CoquetteHeartIcon({
    size = 16,
    filled = false,
    className = 'coquette-icon coquette-icon--heart',
    'aria-label': ariaLabel,
    'data-testid': dataTestId,
}: CoquetteHeartIconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox='0 0 24 24'
            fill='none'
            xmlns='http://www.w3.org/2000/svg'
            className={className}
            aria-hidden={ariaLabel ? undefined : true}
            aria-label={ariaLabel}
            role={ariaLabel ? 'img' : undefined}
            data-testid={dataTestId}
        >
            <path
                d='M12 20.2C12 20.2 4.2 15.1 3.3 9.7C2.7 6.3 5.2 4 8 4C9.9 4 11.3 5 12 6.4C12.7 5 14.1 4 16 4C18.8 4 21.3 6.3 20.7 9.7C19.8 15.1 12 20.2 12 20.2Z'
                fill={filled ? 'currentColor' : 'none'}
                stroke='currentColor'
                strokeWidth='1.8'
                strokeLinecap='round'
                strokeLinejoin='round'
            />
        </svg>
    );
}

export function CoquetteSparklesIcon({
    size = 16,
    className = 'coquette-icon coquette-icon--sparkles',
    'aria-label': ariaLabel,
    'data-testid': dataTestId,
}: CoquetteIconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox='0 0 24 24'
            fill='none'
            xmlns='http://www.w3.org/2000/svg'
            className={className}
            aria-hidden={ariaLabel ? undefined : true}
            aria-label={ariaLabel}
            role={ariaLabel ? 'img' : undefined}
            data-testid={dataTestId}
        >
            <path
                d='M10.5 3.5L12 8.2L16.7 9.7L12 11.2L10.5 15.9L9 11.2L4.3 9.7L9 8.2L10.5 3.5Z'
                fill='currentColor'
                fillOpacity='0.88'
            />
            <path
                d='M18.2 13.5L19 16L21.5 16.8L19 17.6L18.2 20.1L17.4 17.6L14.9 16.8L17.4 16L18.2 13.5Z'
                fill='currentColor'
                fillOpacity='0.68'
            />
            <circle
                cx='17.8'
                cy='6.2'
                r='1.2'
                fill='currentColor'
                fillOpacity='0.75'
            />
        </svg>
    );
}

export function CoquetteRibbonIcon({
    size = 16,
    className = 'coquette-icon coquette-icon--ribbon',
    'aria-label': ariaLabel,
    'data-testid': dataTestId,
}: CoquetteIconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox='0 0 24 24'
            fill='none'
            xmlns='http://www.w3.org/2000/svg'
            className={className}
            aria-hidden={ariaLabel ? undefined : true}
            aria-label={ariaLabel}
            role={ariaLabel ? 'img' : undefined}
            data-testid={dataTestId}
        >
            <path
                d='M7 4.5H17C17.8 4.5 18.5 5.2 18.5 6V20.5L12 16.8L5.5 20.5V6C5.5 5.2 6.2 4.5 7 4.5Z'
                fill='currentColor'
                fillOpacity='0.2'
                stroke='currentColor'
                strokeWidth='1.7'
                strokeLinecap='round'
                strokeLinejoin='round'
            />
            <path
                d='M9 9.5C9.8 8.3 11.2 8.7 12 9.8C12.8 8.7 14.2 8.3 15 9.5C15.5 10.3 14.9 11.4 12 11.4C9.1 11.4 8.5 10.3 9 9.5Z'
                fill='currentColor'
            />
        </svg>
    );
}
