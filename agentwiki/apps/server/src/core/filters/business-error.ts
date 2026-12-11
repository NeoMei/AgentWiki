import { HttpException, HttpStatus } from '@nestjs/common';

export interface BusinessErrorPayload {
  statusCode: number;
  code: string;
  message: string;
  error: string;
  details?: unknown;
}

/**
 * Maps domain-specific error codes to HTTP status and message.
 * This allows API consumers (especially Agents) to programmatically
 * distinguish error scenarios beyond generic HTTP status codes.
 */
const ERROR_CODE_MAP: Record<string, { status: HttpStatus; message: string }> = {
  AUTH_INVALID_CREDENTIALS: { status: HttpStatus.UNAUTHORIZED, message: 'Invalid credentials' },
  AUTH_EMAIL_IN_USE: { status: HttpStatus.CONFLICT, message: 'Email already in use' },
  AUTH_DENIED: { status: HttpStatus.FORBIDDEN, message: 'Authorization was denied' },
  AUTH_EXPIRED: { status: HttpStatus.UNAUTHORIZED, message: 'Authorization has expired' },
  AUTH_RATE_LIMITED: { status: HttpStatus.TOO_MANY_REQUESTS, message: 'Too many requests' },
  AUTH_PASSWORD_POLICY: { status: HttpStatus.BAD_REQUEST, message: 'Password does not meet policy requirements' },
  AUTH_NAME_POLICY: { status: HttpStatus.BAD_REQUEST, message: 'Name cannot contain whitespace' },
  AUTH_PASSWORD_MISMATCH: { status: HttpStatus.BAD_REQUEST, message: 'Passwords do not match' },
  AUTH_INVALID_STATE: { status: HttpStatus.CONFLICT, message: 'Authentication state does not allow this operation' },
  AUTH_SCOPE_REQUIRED: { status: HttpStatus.FORBIDDEN, message: 'Required scope is missing' },
  HUMAN_AUTH_REQUIRED: { status: HttpStatus.FORBIDDEN, message: 'This operation requires a human account' },
  PERSONAL_TOKEN_LEGACY: { status: HttpStatus.CONFLICT, message: 'This personal access token predates retrieval support' },
  LOCAL_SYNC_CODE_INVALID: { status: HttpStatus.UNAUTHORIZED, message: 'Local sync installation code is invalid or expired' },
  LOCAL_SYNC_CODE_EXPIRED: { status: HttpStatus.UNAUTHORIZED, message: 'Local sync installation code has expired' },
  LOCAL_SYNC_VERSION_UNSUPPORTED: { status: HttpStatus.CONFLICT, message: 'Local sync plugin version is unsupported' },
  ONBOARDING_IDEMPOTENCY_KEY_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Idempotency-Key is missing or invalid' },
  ONBOARDING_PLAN_HASH_MISMATCH: { status: HttpStatus.BAD_REQUEST, message: 'Onboarding server plan does not match the authorized session' },
  ONBOARDING_REPLAY_MISMATCH: { status: HttpStatus.CONFLICT, message: 'Onboarding replay does not match the original request' },
  SPACE_ACCESS_DENIED: { status: HttpStatus.FORBIDDEN, message: 'Space access denied' },
  SPACE_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Space not found' },
  RESOURCE_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Resource not found' },
  RESOURCE_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Resource conflict' },
  ATTACHMENT_REFERENCED: {
    status: HttpStatus.CONFLICT,
    message: 'Attachment is referenced by the current revision',
  },
  ATTACHMENT_NAME_CONFLICT: { status: HttpStatus.CONFLICT, message: 'An attachment already uses this name' },
  ATTACHMENT_REFERENCE_INVALID: { status: HttpStatus.CONFLICT, message: 'Attachment reference is invalid or ambiguous' },
  ATTACHMENT_MISSING: { status: HttpStatus.CONFLICT, message: 'Referenced attachment is missing' },
  SOURCE_VERSION_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Source input changed; regenerate the candidate' },
  SOURCE_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Source is invalid' },
  SOURCE_TOO_LARGE: { status: HttpStatus.BAD_REQUEST, message: 'Source exceeds size limit' },
  KNOWLEDGE_BUNDLE_INVALID: { status: HttpStatus.BAD_REQUEST, message: "Knowledge bundle is invalid or violates schema constraints" },
  KNOWLEDGE_BASE_STALE: { status: HttpStatus.CONFLICT, message: "The provided base revision is not the current space revision" },
  KNOWLEDGE_REVISION_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: "Knowledge revision not found" },
  SYNC_CONFIRMATION_REQUIRED: { status: HttpStatus.BAD_REQUEST, message: 'Explicit confirmation is required before synchronization' },
  RUN_NOT_RETRYABLE: { status: HttpStatus.CONFLICT, message: 'Run cannot be retried' },
  CHANGESET_INVALID_STATE: { status: HttpStatus.CONFLICT, message: 'Change set state does not allow this operation' },
  CHANGESET_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Change set conflicts with newer resource state' },
  PAGE_VERSION_CONFLICT: { status: HttpStatus.CONFLICT, message: 'The target Page changed after the task was claimed' },
  APPROVAL_REQUIRED: { status: HttpStatus.FORBIDDEN, message: 'Approval is required before publishing' },
  MEMORY_QUOTA_EXCEEDED: { status: HttpStatus.TOO_MANY_REQUESTS, message: 'Memory quota exceeded' },
  PAGE_TEMPLATE_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Page template input is invalid' },
  PAGE_TEMPLATE_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Page template not found' },
  PAGE_TEMPLATE_VERSION_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Page template version not found' },
  PAGE_TEMPLATE_ARCHIVED: { status: HttpStatus.CONFLICT, message: 'Page template is archived' },
  PAGE_TEMPLATE_VERSION_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Page template changed; reload before saving' },
  PAGE_TEMPLATE_NAME_CONFLICT: { status: HttpStatus.CONFLICT, message: 'A Space template already uses this name' },
  TASKBOARD_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Taskboard input is invalid' },
  TASKBOARD_TASK_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Taskboard task not found' },
  TASKBOARD_PARENT_NOT_FOUND: { status: HttpStatus.BAD_REQUEST, message: 'Taskboard parent task not found' },
  TASKBOARD_DUPLICATE_ID: { status: HttpStatus.CONFLICT, message: 'Taskboard task id already exists' },
  TASKBOARD_STATUS_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Taskboard task status changed concurrently' },
  TASKBOARD_TASK_CLAIMED: { status: HttpStatus.CONFLICT, message: 'Taskboard task is claimed by another actor' },
  TASKBOARD_DEPENDENCY_UNMET: { status: HttpStatus.CONFLICT, message: 'Taskboard task dependencies are not done' },
  TASKBOARD_PLAN_NO_TASKS: { status: HttpStatus.BAD_REQUEST, message: 'Taskboard plan contains no executable tasks' },
  PAGE_TEMPLATE_UPGRADE_CONFLICT: { status: HttpStatus.CONFLICT, message: 'This workflow snapshot was already upgraded with different settings' },
  PAGE_TEMPLATE_QUOTA_EXCEEDED: { status: HttpStatus.TOO_MANY_REQUESTS, message: 'Space page template quota exceeded' },
  PAGE_TEMPLATE_PERMISSION_DENIED: { status: HttpStatus.FORBIDDEN, message: 'This human member cannot manage page templates' },
  PAGE_TEMPLATE_WARNING_CONFIRMATION_REQUIRED: { status: HttpStatus.BAD_REQUEST, message: 'Explicit template warning confirmation is required' },
  SOURCE_CHANGED: { status: HttpStatus.CONFLICT, message: 'Template source changed; refresh the preview before saving' },
  PAGE_TEMPLATE_SOURCE_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Template source page is invalid' },
  PAGE_TEMPLATE_SOURCE_STALE: { status: HttpStatus.CONFLICT, message: 'Template source page changed; reload before saving' },
  PAGE_TEMPLATE_SYSTEM_IMMUTABLE: { status: HttpStatus.CONFLICT, message: 'System page templates are immutable' },
  PAGE_TEMPLATE_AGENT_UNSUPPORTED: { status: HttpStatus.FORBIDDEN, message: 'Agents cannot use page template source fields' },
  COMPOSITE_TEMPLATE_FEATURE_DISABLED: { status: HttpStatus.CONFLICT, message: 'Composite template creation is not enabled for this Space' },
  PAGE_TEMPLATE_INSTANTIATION_IDEMPOTENCY_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Idempotency key was reused for another template instantiation' },
  PAGE_TEMPLATE_INSTANTIATION_UNSUPPORTED: { status: HttpStatus.CONFLICT, message: 'Requested template instantiation features are not enabled' },
  PAGE_TEMPLATE_INSTANTIATION_RETRY_REQUIRED: { status: HttpStatus.CONFLICT, message: 'Template instantiation conflicted; retry with the same idempotency key' },
  FOLDER_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Folder not found' },
  FOLDER_NAME_CONFLICT: { status: HttpStatus.CONFLICT, message: 'A sibling Folder already uses this name' },
  PAGE_TITLE_CONFLICT: { status: HttpStatus.CONFLICT, message: 'A sibling Page already uses this title' },
  FOLDER_INVALID_NAME: { status: HttpStatus.BAD_REQUEST, message: 'Folder name is not portable' },
  FOLDER_CYCLE: { status: HttpStatus.CONFLICT, message: 'Folder move would create a cycle' },
  FOLDER_DEPTH_LIMIT: { status: HttpStatus.BAD_REQUEST, message: 'Folder depth limit exceeded' },
  FOLDER_COUNT_LIMIT: { status: HttpStatus.BAD_REQUEST, message: 'Folder count limit exceeded' },
  CONTENT_TREE_BODY_LIMIT: { status: HttpStatus.CONFLICT, message: 'Space body limit exceeded' },
  FOLDER_MUTATION_LIMIT: { status: HttpStatus.BAD_REQUEST, message: 'Folder mutation limit exceeded' },
  FOLDER_PATH_TOO_LONG: { status: HttpStatus.BAD_REQUEST, message: 'Folder path is too long' },
  CONTENT_TREE_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Content tree changed; reload before retrying' },
  CONTENT_TREE_REVISION_GONE: { status: HttpStatus.GONE, message: 'Revision is not available' },
  CONTENT_TREE_CURSOR_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Content tree cursor is invalid' },
  CONTENT_TREE_PAGE_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Page not found' },
  CONTENT_TREE_INVALID_ACTOR: { status: HttpStatus.BAD_REQUEST, message: 'Content tree actor is invalid' },
  CONTENT_TREE_SPACE_FORBIDDEN: { status: HttpStatus.FORBIDDEN, message: 'Space access denied' },
  CONTENT_TREE_SPACE_READ_ONLY: { status: HttpStatus.FORBIDDEN, message: 'This Space membership is read-only' },
  CONTENT_TREE_PAYLOAD_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Content tree payload is invalid' },
  CONTENT_TREE_PATH_COLLISION: { status: HttpStatus.CONFLICT, message: 'Content tree path conflicts with another item' },
  CONTENT_TREE_ID_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Content tree id belongs to another resource' },
  CONTENT_TREE_TAKE_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Content tree take is invalid' },
  FOLDER_DELETE_IMPACT_CHANGED: { status: HttpStatus.CONFLICT, message: 'Folder delete impact changed' },
  FOLDER_RESTORE_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Folder restore conflicts with current content' },
  MARKDOWN_REFERENCE_AMBIGUOUS: { status: HttpStatus.CONFLICT, message: 'Markdown reference is ambiguous' },
  PAGE_PARENT_DEPRECATED: { status: HttpStatus.CONFLICT, message: 'Legacy Page parent placement cannot be mapped safely' },
  COLLABORATION_TEMPLATE_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Collaboration template is invalid' },
  COLLABORATION_TEMPLATE_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Collaboration template not found' },
  COLLABORATION_SYSTEM_TEMPLATE_IMMUTABLE: { status: HttpStatus.CONFLICT, message: 'System collaboration templates are immutable' },
  COLLABORATION_TEMPLATE_VERSION_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Collaboration template changed; reload before saving' },
  COLLABORATION_HUMAN_PERMISSION_DENIED: { status: HttpStatus.FORBIDDEN, message: 'This human member cannot perform the collaboration action' },
  COLLABORATION_RUN_VERSION_CONFLICT: { status: HttpStatus.CONFLICT, message: 'Collaboration run draft changed; reload before continuing' },
  COLLABORATION_HISTORY_QUERY_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Collaboration history query is invalid' },
  COLLABORATION_HISTORY_PAGE_TOO_LARGE: { status: HttpStatus.PAYLOAD_TOO_LARGE, message: 'Collaboration history page exceeds the response budget' },
  COLLABORATION_RUN_LIST_QUERY_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Collaboration run list query is invalid' },
  COLLABORATION_RUN_TERMINAL: { status: HttpStatus.CONFLICT, message: 'The collaboration run is terminal' },
  COLLABORATION_PROGRESS_INVARIANT: { status: HttpStatus.CONFLICT, message: 'Collaboration progression state requires human recovery' },
  COLLABORATION_AGENT_INACTIVE: { status: HttpStatus.CONFLICT, message: 'A bound Agent is inactive' },
  COLLABORATION_AGENT_CANNOT_EXECUTE: { status: HttpStatus.FORBIDDEN, message: 'A bound Agent cannot execute collaboration tasks' },
  COLLABORATION_AGENT_NOT_BOUND: { status: HttpStatus.FORBIDDEN, message: 'The Agent is not a bound or assigned participant in this run' },
  COLLABORATION_LEASE_EXPIRED: { status: HttpStatus.CONFLICT, message: 'The collaboration task lease expired' },
  COLLABORATION_TODO_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Collaboration Todo not found' },
  COLLABORATION_TODO_OUT_OF_ORDER: { status: HttpStatus.CONFLICT, message: 'Required earlier Todo items must finish first' },
  COLLABORATION_TODO_TRANSITION_INVALID: { status: HttpStatus.CONFLICT, message: 'Collaboration Todo transition is invalid' },
  COLLABORATION_EXTERNAL_REFERENCE_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'External Artifact reference is invalid' },
  COLLABORATION_REVIEWER_DENIED: { status: HttpStatus.FORBIDDEN, message: 'The human member is not an allowed reviewer' },
  COLLABORATION_REVIEW_TERMINATE_DENIED: { status: HttpStatus.FORBIDDEN, message: 'This review gate cannot terminate the run' },
  COLLABORATION_IDEMPOTENCY_MISMATCH: { status: HttpStatus.CONFLICT, message: 'Idempotency key was reused for another collaboration action' },
  QUOTA_SPACE_LIMIT_EXCEEDED: { status: HttpStatus.FORBIDDEN, message: 'Space count limit reached for your current plan' },
  QUOTA_PAGE_LIMIT_EXCEEDED: { status: HttpStatus.FORBIDDEN, message: 'Page count limit reached for your current plan' },
  QUOTA_AGENT_LIMIT_EXCEEDED: { status: HttpStatus.FORBIDDEN, message: 'Agent credential limit reached for your current plan' },
  QUOTA_STORAGE_LIMIT_EXCEEDED: { status: HttpStatus.FORBIDDEN, message: 'Attachment storage limit reached for your current plan' },
  QUOTA_FILE_SIZE_EXCEEDED: { status: HttpStatus.PAYLOAD_TOO_LARGE, message: 'Attachment file size exceeds your current plan limit' },
  QUOTA_HISTORY_LIMIT_EXCEEDED: { status: HttpStatus.FORBIDDEN, message: 'This historical version is outside your current plan retention window' },
};

function errorNameFor(status: HttpStatus): string {
  return status === HttpStatus.UNAUTHORIZED ? 'Unauthorized'
    : status === HttpStatus.FORBIDDEN ? 'Forbidden'
    : status === HttpStatus.NOT_FOUND ? 'Not Found'
    : status === HttpStatus.GONE ? 'Gone'
    : status === HttpStatus.CONFLICT ? 'Conflict'
    : status === HttpStatus.TOO_MANY_REQUESTS ? 'Too Many Requests'
    : status === HttpStatus.PAYLOAD_TOO_LARGE ? 'Payload Too Large'
    : 'Bad Request';
}

export class BusinessException extends HttpException {
  readonly businessCode: string;
  readonly statusCode: number;

  constructor(code: keyof typeof ERROR_CODE_MAP, messageOverride?: string, details?: unknown) {
    const def = ERROR_CODE_MAP[code];
    const payload: BusinessErrorPayload = {
      statusCode: def.status,
      code,
      message: messageOverride || def.message,
      error: errorNameFor(def.status),
      ...(details === undefined ? {} : { details }),
    };
    super(payload, def.status);
    this.businessCode = code;
    this.statusCode = def.status;
  }
}

export function getBusinessCode(exception: unknown): string | undefined {
  if (exception instanceof BusinessException) {
    return exception.businessCode;
  }
  if (exception instanceof HttpException) {
    const body = exception.getResponse();
    if (typeof body === 'object' && body !== null && 'code' in body) {
      const code = (body as Record<string, unknown>).code;
      if (typeof code === 'string' && code in ERROR_CODE_MAP) return code;
    }
  }
  return undefined;
}
