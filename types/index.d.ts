/** Wire contract for the dsh-upload upload endpoint. */

/** The prompt-mode service: reference the @-mentioned file (no copy). */
export interface DshUploadService {
  readonly handleUpload: (req: unknown, res: unknown) => Promise<void>;
}

/** Successful upload / reference result returned by POST /api/dsh-upload. */
export interface UploadResult {
  ok: true;
  /** Sanitized file name as stored / referenced. */
  name: string;
  /** Workspace-relative path (forward slashes). */
  path: string;
  /** Absolute path on disk. */
  absolute: string;
  /** True when the referenced file already existed and was not re-uploaded. */
  existing?: boolean;
}

/** Error result returned by POST /api/dsh-upload. */
export interface UploadError {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}

export type UploadResponse = UploadResult | UploadError;
