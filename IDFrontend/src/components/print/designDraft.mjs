import { designStyles } from './customerTextStyle.mjs';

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

function matchingDraft(productId, template, navigationDraft) {
  if (navigationDraft?.version === template.version) return navigationDraft;
  try {
    const draft = JSON.parse(window.localStorage.getItem(storageKey(productId)));
    if (draft?.version === template.version) return draft;
  } catch {
    // The editor is usable when storage is disabled or an old draft cannot be parsed.
  }
  return null;
}

export function loadDesignDraft(productId, template, navigationDraft) {
  return designValues(template, matchingDraft(productId, template, navigationDraft)?.values);
}

export function loadDesignStyles(productId, template, navigationDraft) {
  return designStyles(template, matchingDraft(productId, template, navigationDraft)?.styles);
}

export function saveDesignDraft(productId, template, values, styles = {}) {
  try {
    const allowedStyles = designStyles(template, styles);
    window.localStorage.setItem(storageKey(productId), JSON.stringify({
      version: template.version,
      values: designValues(template, values),
      ...(Object.keys(allowedStyles).length ? {styles:allowedStyles} : {}),
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearDesignDraft(productId, template, values, styles = {}) {
  try {
    const key = storageKey(productId);
    const draft = JSON.parse(window.localStorage.getItem(key));
    if (draft?.version === template.version &&
        JSON.stringify(draft.values) === JSON.stringify(designValues(template, values)) &&
        JSON.stringify(designStyles(template,draft.styles)) === JSON.stringify(designStyles(template,styles))) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // The order has already been accepted when storage is cleared.
  }
}
