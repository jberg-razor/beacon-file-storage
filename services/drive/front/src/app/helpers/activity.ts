// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

const VERBS: Record<string, string> = {
  create: 'created this',
  upload: 'uploaded this file',
  'new-version': 'uploaded a new version',
  edit: 'edited',
  rename: 'renamed this',
  move: 'moved this',
  mark: 'changed the marking',
  copy: 'copied this',
  delete: 'moved this to the Recycle Bin',
  restore: 'restored this from the Recycle Bin',
  'restore-version': 'restored an earlier version',
  purge: 'deleted this permanently',
  view: 'opened this',
  download: 'downloaded this',
  ask: 'asked Beacon about this',
};

/** A readable phrase for an audit action, falling back to the action's own words. */
export function describeActivity(action: string): string {
  return VERBS[action] ?? action.replace(/[-_]/g, ' ');
}
