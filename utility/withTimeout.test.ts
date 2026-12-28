import { describe, expect, it, jest } from '@jest/globals';
import { withTimeout } from './withTimeout';

describe('withTimeout', () => {
  it('passes through a result or an error that arrives in time', async () => {
    await expect(withTimeout(Promise.resolve(1), 1000)).resolves.toBe(1);
    await expect(withTimeout(Promise.reject(new Error('no')), 1000)).rejects.toThrow('no');
  });

  it('rejects a promise that never settles', async () => {
    jest.useFakeTimers();
    const result = expect(withTimeout(new Promise(() => {}), 1000)).rejects.toThrow('Timed out');
    jest.advanceTimersByTime(1000);
    await result;
    jest.useRealTimers();
  });
});
