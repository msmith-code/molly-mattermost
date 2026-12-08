// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {useLayoutEffect, useMemo, useRef, useState} from 'react';

const BASE_MODAL_Z_INDEX = 1050; // Bootstrap default modal z-index
const Z_INDEX_INCREMENT = 10; // Increment for each stacked modal level

type StackedModalResult = {

    /**
     * Whether the modal should render its own backdrop
     */
    shouldRenderBackdrop: boolean;

    /**
     * Style object for the modal element
     */
    modalStyle: React.CSSProperties;
};

/**
 * A hook that manages stacked modals, controlling backdrop visibility and z-index values.
 *
 * @param isStacked Whether this modal is stacked on top of another modal
 * @param isOpen Whether the modal is currently open
 * @returns An object with properties to control modal and backdrop rendering
 */
export function useStackedModal(
    isStacked: boolean,
    isOpen: boolean,
): StackedModalResult {
    // State to track whether this modal should render its own backdrop
    const [shouldRenderBackdrop, setShouldRenderBackdrop] = useState(!isStacked);

    // State to track z-index values
    const [zIndexes, setZIndexes] = useState({
        modal: BASE_MODAL_Z_INDEX,
    });

    // Ref to store the parent modal's backdrop element
    const backdropRef = useRef<HTMLElement | null>(null);

    // Ref to store the original opacity of the parent modal's backdrop
    const originalBackdropOpacityRef = useRef<string | null>(null);

    useLayoutEffect(() => {
        // If this is not a stacked modal, do nothing
        if (!isStacked) {
            return;
        }

        // If modal is closed, reset state and do cleanup
        if (!isOpen) {
            setShouldRenderBackdrop(false);
            setZIndexes({
                modal: BASE_MODAL_Z_INDEX,
            });
            return;
        }

        // Function to adjust the backdrop for stacked modals
        const adjustBackdrop = () => {
            // For stacked modals, we want to render our own backdrop
            setShouldRenderBackdrop(true);

            // Calculate the z-index for the stacked modal
            const stackedModalZIndex = BASE_MODAL_Z_INDEX + Z_INDEX_INCREMENT;

            setZIndexes({
                modal: stackedModalZIndex,
            });

            // Adjust the parent backdrop's opacity
            if (typeof document !== 'undefined') {
                // Find all existing backdrops in the DOM
                const backdrops = document.querySelectorAll('.modal-backdrop');
                if (backdrops.length > 0) {
                    // Get the most recent backdrop (the one with the highest z-index)
                    // This should be the backdrop of the parent modal
                    const parentBackdrop = backdrops[backdrops.length - 1] as HTMLElement;
                    backdropRef.current = parentBackdrop;
                    originalBackdropOpacityRef.current = parentBackdrop.style.opacity || '0.5'; // Default Bootstrap backdrop opacity

                    // Add a transition for smooth opacity change
                    parentBackdrop.style.transition = 'opacity 150ms ease-in-out';
                    parentBackdrop.style.opacity = '0';
                }
            }
        };

        adjustBackdrop();

        // Cleanup function
        // eslint-disable-next-line consistent-return
        return () => {
            // Restore original backdrop properties
            if (backdropRef.current) {
                if (originalBackdropOpacityRef.current) {
                    // Restore original opacity if it was stored
                    // Keep the transition for a smooth fade-in
                    backdropRef.current.style.transition = 'opacity 150ms ease-in-out';
                    backdropRef.current.style.opacity = originalBackdropOpacityRef.current;
                }

                // Clear refs
                backdropRef.current = null;
                originalBackdropOpacityRef.current = null;
            }
        };
    }, [isOpen, isStacked]);

    const modalStyle = useMemo(() => {
        return isStacked ? {
            zIndex: zIndexes.modal,
        } : {};
    }, [isStacked, zIndexes.modal]);

    return {
        shouldRenderBackdrop,
        modalStyle,
    };
}
