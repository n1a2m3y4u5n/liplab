import type { RouteObject } from 'react-router';
import { Placeholder } from '../Placeholder';

export const shell: RouteObject[] = [{ path: 'practice/*', element: <Placeholder title="연습" /> }];
export const full: RouteObject[] = [];
