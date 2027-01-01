/** A round profile photo, or the student's initials if there isn't one. */
export default function StudentPhoto({
  url,
  firstName,
  lastName,
  size,
}: {
  url: string | undefined;
  firstName: string;
  lastName: string;
  size: "small" | "medium" | "large";
}) {
  const sizeClass = {
    small: "size-9 text-xs",
    medium: "size-14 text-lg",
    large: "size-24 text-2xl",
  }[size];
  if (url) {
    return (
      // The links are private and expire, so next/image can't optimize them.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        loading="lazy"
        src={url}
        // In the list, the name is right beside the photo.
        alt={size !== "large" ? "" : `Photo of ${firstName} ${lastName}`}
        className={`${sizeClass} shrink-0 rounded-full bg-zinc-200 object-cover dark:bg-zinc-800`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-zinc-200 font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`}
    >
      {firstName.charAt(0)}
      {lastName.charAt(0)}
    </span>
  );
}
