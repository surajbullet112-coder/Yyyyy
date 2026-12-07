export function uploadCompletionStatus(qualityError?: string): 'completed' | 'quality_failed' {
  return qualityError ? 'quality_failed' : 'completed';
}

export function isUploadRetryable(status: string) {
  return status === 'pending' || status === 'error' || status === 'quality_failed';
}