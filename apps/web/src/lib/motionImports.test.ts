/// <reference types="node" /> // vitest 5부터 node 타입을 따라 끌고 오지 않아 시험 파일에서 직접 부른다
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The full `motion` component drags every animation feature into the entry chunk; the app renders `m` inside
// LazyMotion (components/me/AppMotionConfig) and imports it as `m as motion`. This keeps it that way.
const SRC = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe('motion imports', () => {
  it('no file imports the full motion component', () => {
    const bad = files(SRC).filter((f) => {
      const imp = readFileSync(f, 'utf8').match(/import \{([^}]*)\} from 'motion\/react'/);
      return !!imp && imp[1].split(',').map((x) => x.trim()).some((x) => x === 'motion' || x.startsWith('motion as'));
    });
    expect(bad.map((f) => f.slice(SRC.length + 1))).toEqual([]);
  });
});
