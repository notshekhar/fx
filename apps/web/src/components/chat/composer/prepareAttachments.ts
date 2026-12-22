import {
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
} from "@loop/contracts";
import { randomUUID } from "~/lib/utils";
import type { ComposerImageAttachment } from "../../../composerDraftStore";
import { compressImageToByteLimit } from "../../../lib/imageCompression";
import {
  classifyAttachment,
  describeAttachmentRejection,
  type ModelAttachmentSupport,
} from "../../../loop/modelAttachments";

/** The files the chosen model will take, and why the last refused one was refused. */
export function acceptAttachments(
  files: ReadonlyArray<File>,
  input: { support: ModelAttachmentSupport; selectedModel: string; reservedCount: number },
): { acceptedFiles: File[]; error: string | null } {
  const acceptedFiles: File[] = [];
  let error: string | null = null;
  for (const file of files) {
    // Gated on what the CHOSEN MODEL can receive, the way the terminal gates
    // a drop. Attaching to a model that cannot read it is not a smaller
    // failure than refusing: core drops the attachment and puts the path
    // back in the text, so the model answers about a picture it never saw
    // and looks like it ignored you.
    const verdict = classifyAttachment(file.type, input.support);
    if (!verdict.ok) {
      error = describeAttachmentRejection(
        verdict.reason,
        file.name,
        input.selectedModel || "This model",
        input.support,
      );
      continue;
    }
    if (input.reservedCount + acceptedFiles.length >= PROVIDER_SEND_TURN_MAX_ATTACHMENTS) {
      error = `You can attach up to ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} files per message.`;
      break;
    }
    acceptedFiles.push(file);
  }
  return { acceptedFiles, error };
}

/** Accepted files as attachments ready to send, and what went wrong with the last bad one. */
export async function prepareAttachments(
  files: ReadonlyArray<File>,
): Promise<{ attachments: ComposerImageAttachment[]; error: string | null }> {
  const attachments: ComposerImageAttachment[] = [];
  let error: string | null = null;
  for (const file of files) {
    const prepared = await prepareAttachment(file);
    if (typeof prepared === "string") error = prepared;
    else attachments.push(prepared);
  }
  return { attachments, error };
}

/** One file as an attachment, or the sentence that says why it can't be one. */
async function prepareAttachment(file: File): Promise<ComposerImageAttachment | string> {
  // A PDF cannot be downscaled — there is no lossy version of it — so it
  // is size-checked and taken as-is. Only images go through the
  // compressor, and only images get a preview URL; an object URL for a
  // PDF would load in the chip's <img> as a broken image rather than
  // falling through to the file-name card.
  const isImage = file.type.toLowerCase().startsWith("image/");
  if (!isImage) {
    if (file.size > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) {
      return `'${file.name}' is too large to attach.`;
    }
    return {
      type: "file",
      id: randomUUID(),
      name: file.name || "file",
      mimeType: file.type,
      sizeBytes: file.size,
      previewUrl: "",
      file,
    };
  }
  // Images over the wire cap are downscaled to fit rather than
  // refused; files already within it pass through byte-for-byte.
  const compressed = await compressImageToByteLimit(file, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES);
  if (!compressed.ok) {
    return compressed.reason === "unreadable"
      ? `'${file.name}' could not be read as an image.`
      : `'${file.name}' is too large to attach, even after compression.`;
  }
  const attachmentFile = compressed.file;
  return {
    type: "image",
    id: randomUUID(),
    name: attachmentFile.name || "image",
    mimeType: attachmentFile.type,
    sizeBytes: attachmentFile.size,
    previewUrl: URL.createObjectURL(attachmentFile),
    file: attachmentFile,
  };
}
