const storageKey = productId => 'sk-print-draft:' + productId;
const editableFields = template => template.pages.flatMap(page => page.fields);

export function designValues(template, candidate) {
  return Object.fromEntries(editableFields(template).map(field => {
    const value = candidate?.[field.id];
    return [
      field.id,
      typeof value === 'string' && !/[\u0000-\u001f\u007f]/.test(value)
        ? value.slice(0, field.maxLength)
        : field.defaultValue,
    ];
  }));
}

export function loadDesignDraft(productId, template, navigationDraft) {
  if (navigationDraft?.version === template.version) {
    return designValues(template, navigationDraft.values);
  }
  try {
    const draft = JSON.parse(window.localStorage.getItem(storageKey(productId)));
    if (draft?.version === template.version) return designValues(template, draft.values);
  } catch {
    // The editor is usable when storage is disabled or an old draft cannot be parsed.
  }
  return designValues(template);
}

export function saveDesignDraft(productId, template, values) {
  try {
    window.localStorage.setItem(storageKey(productId), JSON.stringify({
      version: template.version,
      values: designValues(template, values),
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearDesignDraft(productId, template, values) {
  try {
    const key = storageKey(productId);
    const draft = JSON.parse(window.localStorage.getItem(key));
    if (draft?.version === template.version &&
        JSON.stringify(draft.values) === JSON.stringify(designValues(template, values))) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // The order has already been accepted when storage is cleared.
  }
}
