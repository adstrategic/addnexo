/**
 * Shared shapes for the embeddable document list and viewer.
 *
 * Deliberately structural rather than tied to the `Document` response type:
 * dispatch orders carry their own row type (whose organization field is spelled
 * `DOCOrganizacionId`), so a nominal dependency would exclude them. Only the
 * fields these components actually render belong here.
 */
export interface DocumentListItem {
  DOCId: number;
  DOCFileName: string;
  DOCOriginalFileName: string;
  DOCFileSize: number;
  DOCMimeType: string;
  DOCUploadedAt: string;
  DOCUploadedBy: string;
}

/**
 * Resolves a signed URL for one document.
 *
 * Exists because the document routes are not interchangeable: `/documents` is
 * admin-only, while `/dispatch-orders/documents` also admits warehouse_manager.
 * Dispatch orders therefore pass their own resolver so those users keep access.
 *
 * `download` selects the disposition — true attaches, false renders inline.
 */
export type GetDocumentUrl = (
  documentId: number,
  download: boolean,
) => Promise<string>;
