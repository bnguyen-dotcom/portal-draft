-- Messages people have started but not sent. Only the writer ever sees them,
-- and one is deleted when it's sent or thrown away.
CREATE TABLE public.message_drafts (
  draft_id   uuid PRIMARY KEY,
  user_id    text NOT NULL REFERENCES public.portal_users (user_id),
  -- The conversation it answers. Empty for a new message.
  thread_id  uuid REFERENCES public.message_threads (thread_id),
  subject    text NOT NULL DEFAULT '' CHECK (length(subject) <= 150),
  -- The text and its formatting, in the same form as messages.rich.
  rich       jsonb NOT NULL,
  people     text[] NOT NULL DEFAULT '{}',
  groups     text[] NOT NULL DEFAULT '{}',
  -- For answers: the message it answers, and whether it goes to everyone.
  answer     text NOT NULL DEFAULT '',
  everyone   boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX message_drafts_user_idx ON public.message_drafts (user_id, updated_at);

-- Files in a draft are kept for as long as the draft is.
ALTER TABLE public.message_files ADD COLUMN draft_id uuid
  REFERENCES public.message_drafts (draft_id) ON DELETE SET NULL;
CREATE INDEX message_files_draft_idx ON public.message_files (draft_id);

-- No policies, so Amplify's public data API can't read or change this table.
ALTER TABLE public.message_drafts ENABLE ROW LEVEL SECURITY;
