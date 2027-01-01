-- How a message is formatted, as a small list of lines that the portal checks
-- before saving. Empty for plain messages. "body" always has the text itself.
ALTER TABLE public.messages ADD COLUMN rich jsonb;
-- When the sender moved it to Archived. Receivers have their own archived_at.
ALTER TABLE public.messages ADD COLUMN sender_archived_at timestamptz;

-- Files attached to messages. The files themselves are in S3, under the
-- account of whoever attached them. There's no message until it's sent.
CREATE TABLE public.message_files (
  file_id      uuid PRIMARY KEY,
  message_id   bigint REFERENCES public.messages (message_id),
  uploaded_by  text NOT NULL REFERENCES public.portal_users (user_id),
  file_name    text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size_bytes   bigint NOT NULL CHECK (size_bytes > 0),
  uploaded_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX message_files_message_idx ON public.message_files (message_id);
CREATE INDEX message_files_unsent_idx ON public.message_files (uploaded_by)
  WHERE message_id IS NULL;

-- No policies, so Amplify's public data API can't read or change this table.
ALTER TABLE public.message_files ENABLE ROW LEVEL SECURITY;
