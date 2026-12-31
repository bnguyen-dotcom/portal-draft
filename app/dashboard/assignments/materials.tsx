import { linkClass, mutedClass } from "../grades/styles";
import FileLinks from "./file-links";
import { type FileInfo, type Link, siteOf } from "./rules";

/** The instructions, links and files a teacher gave with an assignment. */
export default function Materials({
  instructions,
  links,
  files,
}: {
  instructions: string;
  links: Link[];
  files: FileInfo[];
}) {
  return (
    <div className="flex flex-col gap-4">
      {instructions && (
        <p className="break-words whitespace-pre-wrap">{instructions}</p>
      )}
      {links.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">Links</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {links.map(({ label, url }, index) => (
              <li key={index} className="break-words">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  {label || siteOf(url)}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {label && <span className={mutedClass}> {siteOf(url)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {files.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">Files</h3>
          <FileLinks files={files} />
        </div>
      )}
    </div>
  );
}
