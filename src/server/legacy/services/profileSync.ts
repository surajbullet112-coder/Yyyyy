type ProfileStore<TProfile> = {
  updateUserProfile: (userId: string, updates: Partial<TProfile>) => TProfile | null;
};

const PROFILE_FIELDS = [
  'name',
  'username',
  'avatarUrl',
  'bio',
  'socialLinks',
  'phoneNumber',
  'privacySettings',
  'notificationSettings',
] as const;

export function updateOwnProfile<TProfile extends Record<string, unknown>>(
  store: ProfileStore<TProfile>,
  authenticatedUserId: string,
  requestBody: Record<string, unknown> = {},
): TProfile | null {
  const updates = Object.fromEntries(
    PROFILE_FIELDS
      .filter((field) => requestBody[field] !== undefined)
      .map((field) => [field, requestBody[field]]),
  ) as Partial<TProfile>;

  return store.updateUserProfile(authenticatedUserId, updates);
}