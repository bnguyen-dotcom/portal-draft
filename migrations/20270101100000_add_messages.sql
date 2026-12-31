-- Switches for the whole portal. There is always exactly one row.
CREATE TABLE public.portal_settings (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- Turning this off hides messages from everyone. It never deletes them.
  messages_on boolean NOT NULL DEFAULT true,
  updated_by  text,
  updated_at  timestamptz
);
INSERT INTO public.portal_settings DEFAULT VALUES;

-- Messages between people with an account. There's no way to delete one:
-- people can only archive what they've received. So the sender and the
-- receiver can't be deleted either, only have their access turned off.
CREATE TABLE public.message_threads (
  thread_id  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject    text NOT NULL CHECK (length(subject) BETWEEN 1 AND 150),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.messages (
  message_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread_id  uuid NOT NULL REFERENCES public.message_threads (thread_id),
  sender_id  text NOT NULL REFERENCES public.portal_users (user_id),
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
  -- Who it went to if groups were chosen, such as "Teachers at Acorn". Then
  -- people don't see who else got it, and replies only go to the sender.
  to_groups  text,
  sent_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_thread_idx ON public.messages (thread_id);
CREATE INDEX messages_sender_idx ON public.messages (sender_id, sent_at);

CREATE TABLE public.message_recipients (
  message_id  bigint NOT NULL REFERENCES public.messages (message_id),
  user_id     text NOT NULL REFERENCES public.portal_users (user_id),
  read_at     timestamptz,
  archived_at timestamptz,
  PRIMARY KEY (message_id, user_id)
);
CREATE INDEX message_recipients_user_idx ON public.message_recipients (user_id);
CREATE INDEX message_recipients_unread_idx ON public.message_recipients (user_id)
  WHERE read_at IS NULL AND archived_at IS NULL;

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.portal_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_recipients ENABLE ROW LEVEL SECURITY;
