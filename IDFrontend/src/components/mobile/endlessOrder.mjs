export const itemKey = item => String(item?._id || item?.category_uuid || item?.id || '');
