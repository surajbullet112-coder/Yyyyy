import { describe, expect, it, vi } from 'vitest';
import { updateOwnProfile } from './profileSync';

describe('updateOwnProfile', () => {
  it('always saves to the authenticated Masti Base user, not a supplied user ID', () => {
    const store = {
      updateUserProfile: vi.fn((userId: string, updates: Record<string, unknown>) => ({ userId, ...updates })),
    };

    const updated = updateOwnProfile(store, 'usr_authenticated_42', {
      userId: 'usr_someone_else',
      role: 'admin',
      name: 'Suraj Creator',
      username: 'suraj_creator',
      avatarUrl: 'https://mastivideo.example/profile/suraj.jpg',
    });

    expect(store.updateUserProfile).toHaveBeenCalledWith('usr_authenticated_42', {
      name: 'Suraj Creator',
      username: 'suraj_creator',
      avatarUrl: 'https://mastivideo.example/profile/suraj.jpg',
    });
    expect(updated?.userId).toBe('usr_authenticated_42');
  });

  it('preserves the same account ID while returning changed name, username, and profile photo', () => {
    const store = {
      updateUserProfile: vi.fn((userId: string, updates: Record<string, unknown>) => ({ userId, ...updates })),
    };

    const updated = updateOwnProfile(store, 'usr_creator_17', {
      name: 'Masti Creator',
      username: 'masti_creator_17',
      avatarUrl: 'https://mastivideo.example/profile/creator.png',
    });

    expect(updated).toEqual({
      userId: 'usr_creator_17',
      name: 'Masti Creator',
      username: 'masti_creator_17',
      avatarUrl: 'https://mastivideo.example/profile/creator.png',
    });
  });
});