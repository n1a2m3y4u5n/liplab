import { Navigate } from 'react-router';

/** /concept → 첫 시안으로 */
export function ConceptIndex() {
  return <Navigate to="/concept/a" replace />;
}
