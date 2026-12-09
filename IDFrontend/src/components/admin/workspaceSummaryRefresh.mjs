export function shouldRefreshWorkspace({ manual, inProgress, visibility, focused, time, lastAttempt }) {
  return !inProgress && (manual || (visibility === 'visible' && focused && time - lastAttempt >= 60_000));
}
