import { describe, expect, it } from 'vitest';
import { fixedCodeAllowed, isSandboxSlug } from './demo-code.js';

describe('fixed demo sign-in code', () => {
  it('is always allowed outside production', () => {
    expect(fixedCodeAllowed({ NODE_ENV: 'development' }, [])).toBe(true);
    expect(fixedCodeAllowed({ NODE_ENV: 'test' }, ['real-tower'])).toBe(true);
  });

  it('is never allowed in production without DEMO_MODE', () => {
    expect(
      fixedCodeAllowed({ NODE_ENV: 'production' }, ['demo-emarat-almas']),
    ).toBe(false);
    expect(
      fixedCodeAllowed({ NODE_ENV: 'production', DEMO_MODE: 'false' }, [
        'example-tower',
      ]),
    ).toBe(false);
  });

  it('with DEMO_MODE, only for phones that belong to sandbox buildings alone', () => {
    const env = { NODE_ENV: 'production', DEMO_MODE: 'true' };
    expect(fixedCodeAllowed(env, ['demo-free-golha'])).toBe(true);
    expect(fixedCodeAllowed(env, ['example-tower', 'demo-talar-aseman'])).toBe(
      true,
    );
    // a real building anywhere in the list closes the door, and so does no building at all
    expect(fixedCodeAllowed(env, ['demo-free-golha', 'milad-tower'])).toBe(
      false,
    );
    expect(fixedCodeAllowed(env, ['milad-tower'])).toBe(false);
    expect(fixedCodeAllowed(env, [])).toBe(false);
  });

  it('recognises sandbox slugs by prefix only', () => {
    expect(isSandboxSlug('demo-x')).toBe(true);
    expect(isSandboxSlug('example-tower')).toBe(true);
    expect(isSandboxSlug('my-demo-tower')).toBe(false);
    expect(isSandboxSlug('example-tower-2')).toBe(false);
  });
});
