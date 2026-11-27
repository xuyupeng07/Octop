/**
 * Chat shell window events.
 *
 * The rail's fold control only owns its own boolean, but opening it while the
 * nav is collapsed would reveal it beside nothing — so the click broadcasts
 * instead of setting the flag directly, and whoever mounts both columns
 * (MainLayout) decides that opening one also brings the other back.
 */
export const EXPAND_CHAT_RAIL_EVENT = "octop:expand-chat-rail";

/**
 * Start a blank conversation (new task) from outside the chat page, e.g. the
 * "新建任务" entry in the main navigation. The chat page owns the action because
 * it must also reset the model / browser-tool selection and keep the current
 * expert.
 */
export const NEW_CHAT_EVENT = "octop:new-chat";
