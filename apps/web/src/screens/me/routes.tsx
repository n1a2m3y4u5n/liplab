import type { RouteObject } from 'react-router';
import { Placeholder } from '../Placeholder';

export const shell: RouteObject[] = [{ path: 'me/*', element: <Placeholder title="나" /> }];
export const full: RouteObject[] = [];
