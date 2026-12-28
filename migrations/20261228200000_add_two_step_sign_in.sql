-- Admins and district staff also enter a code from an authenticator app.
-- Cognito checks the codes. This records which sessions had one, so a session
-- that skipped it is refused.
ALTER TABLE public.portal_users
  ADD COLUMN mfa_at  timestamptz, -- when they set up their app
  ADD COLUMN mfa_jti text;        -- the session they set it up in
