import type { RouteObject } from 'react-router';
import { Placeholder } from '../Placeholder';

export const shell: RouteObject[] = [{ path: 'cards/*', element: <Placeholder title="카드" /> }];
export const full: RouteObject[] = [];
