-- 外部會員與 Refresh Token。欄位名稱與型別對齊舊平台的 custom_app_users 與
-- custom_app_user_sessions，讓匯入不必轉換。資料表用 _aigo_ 前綴，
-- 通用資料表路由必須封鎖這個前綴。

CREATE TABLE IF NOT EXISTS _aigo_app_users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  custom_app_id uuid NOT NULL,
  email         text,
  password_hash text,
  display_name  text NOT NULL,
  avatar_url    text,
  extra_data    jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active     boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_aigo_app_user_email UNIQUE (custom_app_id, email)
);

CREATE TABLE IF NOT EXISTS _aigo_app_user_sessions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  custom_app_user_id uuid NOT NULL REFERENCES _aigo_app_users (id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL,
  expires_at         timestamptz NOT NULL,
  is_revoked         boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_aigo_app_user_sessions_token
  ON _aigo_app_user_sessions (refresh_token_hash);
CREATE INDEX IF NOT EXISTS ix_aigo_app_user_sessions_user
  ON _aigo_app_user_sessions (custom_app_user_id);
