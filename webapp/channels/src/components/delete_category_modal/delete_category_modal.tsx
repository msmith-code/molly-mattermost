// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React, {useCallback} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';

import {GenericModal} from '@mattermost/components';
import type {ChannelCategory} from '@mattermost/types/channel_categories';

import '../category_modal.scss';

type Props = {
    category: ChannelCategory;
    onExited: () => void;
    actions: {
        deleteCategory: (categoryId: string) => void;
    };
};

export default function DeleteCategoryModal(props: Props) {
    const intl = useIntl();

    const handleConfirm = useCallback(() => {
        props.actions.deleteCategory(props.category.id);
    }, [props.actions.deleteCategory, props.category]);

    return (
        <GenericModal
            compassDesign={true}
            ariaLabel={intl.formatMessage({id: 'delete_category_modal.deleteCategory', defaultMessage: 'Delete this category?'})}
            onExited={props.onExited}
            modalHeaderText={(
                <FormattedMessage
                    id='delete_category_modal.deleteCategory'
                    defaultMessage='Delete this category?'
                />
            )}
            handleCancel={props.onExited}
            handleConfirm={handleConfirm}
            confirmButtonText={(
                <FormattedMessage
                    id='delete_category_modal.delete'
                    defaultMessage='Delete'
                />
            )}
            confirmButtonVariant='destructive'
        >
            <span className='delete-category__helpText'>
                <FormattedMessage
                    id='delete_category_modal.helpText'
                    defaultMessage="Channels in <b>{category_name}</b> will move back to the Channels and Direct messages categories. You're not removed from any channels."
                    values={{
                        category_name: props.category.display_name,
                        b: (chunks) => <b>{chunks}</b>,
                    }}
                />
            </span>
        </GenericModal>
    );
}
