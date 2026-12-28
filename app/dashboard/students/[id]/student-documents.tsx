import { query } from "../../../lib/db";
import { MAX_FILE_MB } from "../../../lib/documents";
import DeleteDocumentButton from "./delete-document-button";
import DocumentUpload from "./document-upload";

type StudentDocument = {
  document_id: string;
  file_name: string;
  size_bytes: string;
  uploaded_by: string;
  uploaded_on: string;
};

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Lists a student's files. Check the session before rendering it. */
export default async function StudentDocuments({
  studentId,
  canEdit,
}: {
  studentId: string;
  canEdit: boolean;
}) {
  const result = await query<StudentDocument>(
    `SELECT document_id, file_name, size_bytes, uploaded_by,
       to_char(created_at, 'YYYY-MM-DD') AS uploaded_on
     FROM public.student_documents WHERE student_uuid = $1
     ORDER BY created_at DESC`,
    [studentId],
  ).catch((error: Error) => {
    console.error("Loading documents failed:", error.message);
    return null;
  });

  if (!result) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load documents. Please try again later.
      </p>
    );
  }

  return (
    <>
      {result.rows.length === 0 && <p>No documents yet.</p>}
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {result.rows.map((document) => (
          <li
            key={document.document_id}
            className="flex items-center justify-between gap-4 py-3"
          >
            <div className="min-w-0">
              <a
                href={`/dashboard/documents/${document.document_id}`}
                className="font-medium break-words text-blue-600 hover:underline dark:text-blue-400"
              >
                {document.file_name}
              </a>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {formatSize(Number(document.size_bytes))} · Added{" "}
                {document.uploaded_on} by {document.uploaded_by}
              </p>
            </div>
            {canEdit && (
              <DeleteDocumentButton
                documentId={document.document_id}
                fileName={document.file_name}
              />
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <DocumentUpload studentId={studentId} maxMegabytes={MAX_FILE_MB} />
      )}
    </>
  );
}
