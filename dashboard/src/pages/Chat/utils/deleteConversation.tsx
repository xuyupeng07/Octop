import { Button } from "antd";
import type { TFunction } from "i18next";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import { apiErrorMessage, parseApiError } from "../../../utils/apiError";
import { message as antMessage } from "../../../utils/antdMessage";
import { modal } from "../../../utils/antdModal";

const MOBILE_BREAKPOINT = 768;

/**
 * ``true`` when the thread was deleted.
 * ``null`` when DELETE returned 409 ``THREAD_TURN_ACTIVE`` — the thread stays,
 * and the confirmation dialog must stay open.
 * ``false`` for any other failure.
 */
export type DeleteConversationResult = boolean | null;

/**
 * Delete one conversation. The server deletes its rows only, so this returns
 * without pausing the expert; disk space goes back to idle maintenance.
 */
export async function deleteConversation(
  agentId: string,
  threadId: string,
  t: TFunction,
  isActive: () => boolean = () => true,
): Promise<DeleteConversationResult> {
  if (!isActive()) return false;
  try {
    await octopThreadsApi.delete(agentId, threadId);
    if (isActive()) antMessage.success(t("chat.deleteSessionDone"));
    return true;
  } catch (error) {
    if (!isActive()) return false;
    if (parseApiError(error)?.code === "THREAD_TURN_ACTIVE") {
      antMessage.error(t("apiErrors.THREAD_TURN_ACTIVE"));
      return null;
    }
    antMessage.error(apiErrorMessage(error, t("sessions.deleteFailed"), t));
    return false;
  }
}

/** Confirm deleting a conversation. One action, one consequence. */
export function confirmDeleteConversation(
  t: TFunction,
  onConfirm: () =>
    | DeleteConversationResult
    | void
    | Promise<DeleteConversationResult | void>,
): ReturnType<typeof modal.confirm> {
  const mobile =
    typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT;
  let inflight = false;
  const handle: { destroy?: () => void } = {};
  const confirm = () => {
    if (inflight) return;
    inflight = true;
    // Wait for DELETE. A 409 THREAD_TURN_ACTIVE (`null`) leaves this dialog
    // open; success and other failures close it after the request settles.
    void Promise.resolve()
      .then(() => onConfirm())
      .then((result) => {
        if (result === null) {
          inflight = false;
          return;
        }
        handle.destroy?.();
      })
      .catch(() => {
        handle.destroy?.();
      });
  };
  const buttonStyle = mobile ? { width: "100%" } : undefined;
  const opened = modal.confirm({
    title: t("chat.deleteSessionTitle"),
    icon: null,
    width: mobile ? Math.min(400, Math.max(280, window.innerWidth - 32)) : 420,
    content: <p style={{ margin: 0 }}>{t("chat.deleteSessionBody")}</p>,
    footer: (
      <div
        style={{
          display: "flex",
          flexDirection: mobile ? "column-reverse" : "row",
          justifyContent: "flex-end",
          gap: 8,
          marginTop: 16,
        }}
      >
        <Button style={buttonStyle} onClick={() => handle.destroy?.()}>
          {t("common.cancel")}
        </Button>
        <Button danger type="primary" style={buttonStyle} onClick={confirm}>
          {t("common.delete")}
        </Button>
      </div>
    ),
  });
  handle.destroy = opened.destroy;
  return opened;
}
