import { randomInt } from 'node:crypto';

/**
 * A phone number no other test will draw. Ten random digits after the mobile prefix: the test files run in parallel
 * against one database, and seven digits (the length of a real number) collided now and then on User.phone.
 */
export const phone = () => `+98912${String(randomInt(1e10)).padStart(10, '0')}`;
