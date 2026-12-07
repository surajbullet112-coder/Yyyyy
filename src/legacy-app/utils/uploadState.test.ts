import { describe, expect, it } from 'vitest';
import { isUploadRetryable, uploadCompletionStatus } from './uploadState';

describe('real quality upload completion', () => {
  it('does not report completion when quality generation failed', () => {
    expect(uploadCompletionStatus('360p encoding failed')).toBe('quality_failed');
  });
  it('reports completion after successful quality generation', () => {
    expect(uploadCompletionStatus()).toBe('completed');
  });
  it('allows retrying incomplete qualities but not completed uploads', () => {
    expect(isUploadRetryable('quality_failed')).toBe(true);
    expect(isUploadRetryable('completed')).toBe(false);
  });
});