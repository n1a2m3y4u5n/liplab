import type { RouteObject } from 'react-router';
import { Placeholder } from '../Placeholder';

export const shell: RouteObject[] = [{ path: 'records/*', element: <Placeholder title="기록" /> }];
export const full: RouteObject[] = [];
