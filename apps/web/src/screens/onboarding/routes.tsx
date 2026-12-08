import type { RouteObject } from 'react-router';
import { Placeholder } from '../Placeholder';

export const shell: RouteObject[] = [];
export const full: RouteObject[] = [{ path: '/welcome', element: <Placeholder title="환영" /> }];
