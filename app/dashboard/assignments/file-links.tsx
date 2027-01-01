import type { ReactNode } from "react";
import { linkClass, mutedClass } from "../grades/styles";
import { type FileInfo, formatSize } from "./rules";

/** Files to download. `action` adds something after each one. */
export default function FileLinks({
  files,
  action,
  folder = "/dashboard/assignments/files",
}: {
  files: FileInfo[];
  /** Where they're downloaded from. */
  folder?: string;
  action?: (file: FileInfo) => ReactNode;
}) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {files.map((file) => (
        <li
          key={file.file_id}
          className="flex flex-wrap items-baseline gap-x-2 break-all"
        >
          <a href={`${folder}/${file.file_id}`} className={linkClass}>
            {file.file_name}
          </a>
          <span className={mutedClass}>{formatSize(file.size)}</span>
          {action?.(file)}
        </li>
      ))}
    </ul>
  );
}
