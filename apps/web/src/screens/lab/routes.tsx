import type { RouteObject } from 'react-router';
import { Placeholder } from '../Placeholder';

/** Research kits for the owner's human-gated tasks (docs/03-owner-actions.md). Not in navigation. */
export const shell: RouteObject[] = [];
export const full: RouteObject[] = [{ path: '/lab/*', element: <Placeholder title="연구 도구" /> }];
