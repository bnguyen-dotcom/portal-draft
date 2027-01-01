import { linkClass } from "../../grades/styles";

/** Links to the files sent with a report. */
export default function FileLinks({
  files,
}: {
  files: { file_id: string; file_name: string }[];
}) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-1 flex flex-wrap gap-x-4 text-sm">
      {files.map(({ file_id, file_name }) => (
        <li key={file_id} className="min-w-0 break-words">
          <a
            href={`/dashboard/attendance/absences/files/${file_id}`}
            className={linkClass}
          >
            {file_name}
          </a>
        </li>
      ))}
    </ul>
  );
}
