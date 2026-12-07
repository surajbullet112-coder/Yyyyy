-- Phase 1: Self-Hosted PostgreSQL Schema for MastiBase
-- Non-destructive migration: creates normalized relational tables alongside existing legacy files.

CREATE TABLE IF NOT EXISTS public.users (
  id text PRIMARY KEY,
  firebase_uid text UNIQUE,
  auth_user_id text,
  username text UNIQUE,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone_number text,
  auth_provider text NOT NULL DEFAULT 'email',
  avatar_url text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  followers_count integer NOT NULL DEFAULT 0,
  following_count integer NOT NULL DEFAULT 0,
  posts_count integer NOT NULL DEFAULT 0,
  total_likes integer NOT NULL DEFAULT 0,
  total_comments integer NOT NULL DEFAULT 0,
  total_shares integer NOT NULL DEFAULT 0,
  total_saves integer NOT NULL DEFAULT 0,
  total_videos integer NOT NULL DEFAULT 0,
  is_verified boolean NOT NULL DEFAULT false,
  email_verified boolean NOT NULL DEFAULT false,
  monetization_status text NOT NULL DEFAULT 'eligible',
  privacy_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  notification_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  blocked_users jsonb NOT NULL DEFAULT '[]'::jsonb,
  muted_users jsonb NOT NULL DEFAULT '[]'::jsonb,
  password_hash text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'user',
  api_key text NOT NULL UNIQUE,
  legacy_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (email);
CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON public.users (firebase_uid);
CREATE INDEX IF NOT EXISTS idx_users_phone_number ON public.users (phone_number);

CREATE TABLE IF NOT EXISTS public.user_monetization_profiles (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  monetization_status text NOT NULL DEFAULT 'eligible',
  is_enabled boolean NOT NULL DEFAULT false,
  status_message text,
  app_sync_status text,
  total_earnings double precision NOT NULL DEFAULT 0,
  wallet_balance double precision NOT NULL DEFAULT 0,
  has_wallet_override boolean NOT NULL DEFAULT false,
  has_earnings_override boolean NOT NULL DEFAULT false,
  estimated_monthly_revenue double precision NOT NULL DEFAULT 0,
  rpm double precision NOT NULL DEFAULT 10,
  cpm double precision NOT NULL DEFAULT 10,
  reward_views_target integer NOT NULL DEFAULT 1000,
  reward_amount double precision NOT NULL DEFAULT 10,
  per_view_earning double precision NOT NULL DEFAULT 0.01,
  total_views integer NOT NULL DEFAULT 0,
  monetized_views integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'INR',
  payout_setup_completed boolean NOT NULL DEFAULT false,
  payout_setup_updated_at timestamptz,
  extra_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_payout_kyc (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  method text,
  original_name text,
  account_holder_name text,
  bank_name text,
  account_number text,
  ifsc text,
  upi_id text,
  phonepe_upi_id text,
  pan_number text,
  pan_holder_name text,
  pan_verified boolean NOT NULL DEFAULT false,
  pan_verification_status text NOT NULL DEFAULT 'unverified',
  country text,
  state text,
  district text,
  post text,
  zip_code text,
  mobile_number text,
  gmail_address text,
  raw_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.media_files (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_email text,
  user_name text,
  user_avatar text,
  original_name text NOT NULL,
  stored_name text NOT NULL,
  media_type text NOT NULL,
  mime_type text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  file_url text NOT NULL,
  video_url text,
  thumbnail_url text,
  poster_url text,
  title text,
  caption text,
  hashtags jsonb NOT NULL DEFAULT '[]'::jsonb,
  mentions jsonb NOT NULL DEFAULT '[]'::jsonb,
  music jsonb,
  audio_url text,
  soundtrack_title text,
  duration double precision,
  width integer,
  height integer,
  source_short_side integer,
  visibility text NOT NULL DEFAULT 'public',
  token_version integer NOT NULL DEFAULT 1,
  comments_enabled boolean NOT NULL DEFAULT true,
  duet_enabled boolean NOT NULL DEFAULT true,
  is_original boolean NOT NULL DEFAULT true,
  is_repost boolean NOT NULL DEFAULT false,
  reposted_from_id text,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  folder text NOT NULL DEFAULT 'root',
  likes_count integer NOT NULL DEFAULT 0,
  comments_count integer NOT NULL DEFAULT 0,
  shares_count integer NOT NULL DEFAULT 0,
  views_count integer NOT NULL DEFAULT 0,
  saves_count integer NOT NULL DEFAULT 0,
  downloads_count integer NOT NULL DEFAULT 0,
  qualities jsonb NOT NULL DEFAULT '[]'::jsonb,
  quality_urls jsonb NOT NULL DEFAULT '{}'::jsonb,
  quality_files jsonb NOT NULL DEFAULT '{}'::jsonb,
  quality_sizes jsonb NOT NULL DEFAULT '{}'::jsonb,
  available_qualities jsonb NOT NULL DEFAULT '[]'::jsonb,
  quality_status text,
  hls_url text,
  hls_master_url text,
  data_saver_url text,
  hls_files jsonb NOT NULL DEFAULT '{}'::jsonb,
  hls_status text,
  adaptive_config jsonb,
  storage_provider text NOT NULL DEFAULT 'local',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_media_user_id ON public.media_files (user_id);
CREATE INDEX IF NOT EXISTS idx_media_visibility_created ON public.media_files (visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_stored_name ON public.media_files (stored_name);

CREATE TABLE IF NOT EXISTS public.api_keys (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key_name text NOT NULL,
  key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON public.api_keys (user_id);

CREATE TABLE IF NOT EXISTS public.revoked_api_keys (
  key text PRIMARY KEY,
  revoked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.likes (
  id text PRIMARY KEY,
  media_id text NOT NULL REFERENCES public.media_files(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_likes_media_user ON public.likes (media_id, user_id);

CREATE TABLE IF NOT EXISTS public.saves (
  id text PRIMARY KEY,
  media_id text NOT NULL REFERENCES public.media_files(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_saves_media_user ON public.saves (media_id, user_id);

CREATE TABLE IF NOT EXISTS public.comments (
  id text PRIMARY KEY,
  media_id text NOT NULL REFERENCES public.media_files(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  user_avatar text,
  text text NOT NULL,
  reply_to_comment_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_comments_media_id ON public.comments (media_id);

CREATE TABLE IF NOT EXISTS public.shares (
  id text PRIMARY KEY,
  media_id text NOT NULL REFERENCES public.media_files(id) ON DELETE CASCADE,
  user_id text,
  platform text,
  share_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shares_media_id ON public.shares (media_id);

CREATE TABLE IF NOT EXISTS public.follows (
  id text PRIMARY KEY,
  follower_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  follower_name text,
  following_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  following_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_follows_pair ON public.follows (follower_id, following_id);

CREATE TABLE IF NOT EXISTS public.chats (
  id text PRIMARY KEY,
  sender_id text NOT NULL,
  sender_name text NOT NULL,
  receiver_id text NOT NULL,
  receiver_name text,
  message text NOT NULL,
  media_url text,
  media_type text,
  is_read boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chats_participants ON public.chats (sender_id, receiver_id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  actor_avatar text,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  media_id text,
  media_thumbnail text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications (user_id);

CREATE TABLE IF NOT EXISTS public.search_history (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  query text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_search_history_user_id ON public.search_history (user_id);

CREATE TABLE IF NOT EXISTS public.watch_history (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  media_id text NOT NULL,
  creator_id text,
  watch_duration_sec double precision NOT NULL DEFAULT 0,
  video_duration_sec double precision NOT NULL DEFAULT 0,
  completion_rate double precision NOT NULL DEFAULT 0,
  completed boolean NOT NULL DEFAULT false,
  replayed boolean NOT NULL DEFAULT false,
  skipped_fast boolean NOT NULL DEFAULT false,
  hashtags jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_watch_history_user_media ON public.watch_history (user_id, media_id);

CREATE TABLE IF NOT EXISTS public.reports (
  id text PRIMARY KEY,
  reporter_id text NOT NULL,
  target_media_id text,
  target_user_id text,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  user_name text,
  user_email text,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  admin_reply text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payout_transactions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount double precision NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  method text NOT NULL,
  account_info text NOT NULL,
  original_name text,
  account_holder_name text,
  bank_name text,
  account_number text,
  ifsc text,
  upi_id text,
  phonepe_upi_id text,
  pan_number text,
  pan_holder_name text,
  pan_verified boolean NOT NULL DEFAULT false,
  pan_verification_status text,
  country text,
  state text,
  post text,
  zip_code text,
  district text,
  mobile_number text,
  gmail_address text,
  status text NOT NULL DEFAULT 'pending',
  transaction_ref text NOT NULL,
  admin_notes text,
  user_name text,
  user_email text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_payouts_user_id ON public.payout_transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_payouts_status ON public.payout_transactions (status);

CREATE TABLE IF NOT EXISTS public.transaction_history (
  id text PRIMARY KEY,
  payout_id text NOT NULL,
  account_key text,
  user_id text NOT NULL,
  user_name text NOT NULL,
  user_email text,
  avatar_url text,
  original_name text,
  account_holder_name text NOT NULL,
  amount double precision NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  method text NOT NULL,
  account_info text NOT NULL,
  bank_name text,
  account_number text,
  ifsc text,
  upi_id text,
  phonepe_upi_id text,
  pan_number text,
  pan_holder_name text,
  pan_verified boolean NOT NULL DEFAULT false,
  pan_verification_status text,
  country text,
  state text,
  post text,
  zip_code text,
  district text,
  mobile_number text,
  gmail_address text,
  transaction_ref text NOT NULL,
  requested_at timestamptz NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  day text NOT NULL,
  month text NOT NULL,
  month_number text NOT NULL,
  year text NOT NULL,
  full_date_label text NOT NULL,
  status text NOT NULL DEFAULT 'completed',
  immutable boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS idx_tx_history_user_id ON public.transaction_history (user_id);
CREATE INDEX IF NOT EXISTS idx_tx_history_payout_id ON public.transaction_history (payout_id);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  transaction_type text NOT NULL,
  direction text NOT NULL,
  amount double precision NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  reference_type text NOT NULL,
  reference_id text NOT NULL,
  challenge_id text,
  challenge_name text,
  status text NOT NULL DEFAULT 'completed',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_id ON public.wallet_transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_reference ON public.wallet_transactions (reference_type, reference_id);

CREATE TABLE IF NOT EXISTS public.creator_challenges (
  id text PRIMARY KEY,
  challenge_name text NOT NULL,
  target_mode text NOT NULL DEFAULT 'all',
  target_user_id text,
  target_user_name text,
  original_videos_target integer NOT NULL,
  views_per_video_target integer NOT NULL,
  total_views_target integer NOT NULL,
  start_date text NOT NULL,
  start_time text NOT NULL,
  expiry_date text NOT NULL,
  expiry_time text NOT NULL,
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  bonus_amount double precision NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creator_challenge_progress (
  id text PRIMARY KEY,
  challenge_id text NOT NULL REFERENCES public.creator_challenges(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_name text,
  user_email text,
  user_avatar text,
  original_videos_count integer NOT NULL DEFAULT 0,
  qualifying_videos_count integer NOT NULL DEFAULT 0,
  total_valid_views integer NOT NULL DEFAULT 0,
  is_eligible boolean NOT NULL DEFAULT false,
  bonus_credited boolean NOT NULL DEFAULT false,
  credited_amount double precision NOT NULL DEFAULT 0,
  credited_at timestamptz,
  wallet_transaction_id text,
  video_breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_challenge_progress_user ON public.creator_challenge_progress (challenge_id, user_id);

CREATE TABLE IF NOT EXISTS public.challenge_view_events (
  id text PRIMARY KEY,
  media_id text NOT NULL,
  creator_id text NOT NULL,
  viewer_id text,
  is_original boolean NOT NULL DEFAULT true,
  viewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_challenge_views_media ON public.challenge_view_events (media_id, creator_id);

CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
