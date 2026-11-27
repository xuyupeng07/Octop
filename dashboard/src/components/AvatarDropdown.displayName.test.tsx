import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "zh" },
  }),
}));

const navigateMock = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigateMock,
}));

vi.mock("../hooks/useUserRole", () => ({
  useUserRole: () => "user",
}));

vi.mock("../hooks/useIsMobile", () => ({
  useIsMobile: () => false,
}));

const layoutModeMock = vi.hoisted(() => ({ setLayoutMode: vi.fn() }));

vi.mock("../context/LayoutModeContext", () => ({
  useLayoutMode: () => ({
    layoutMode: "classic",
    setLayoutMode: layoutModeMock.setLayoutMode,
  }),
}));

vi.mock("../api/modules/auth", () => ({
  authApi: {
    me: () => Promise.resolve({ id: 1, username: "ada", has_password: true }),
    mfaStatus: () =>
      Promise.resolve({
        totp_verified: false,
        passkeys: [],
        recovery_remaining: 0,
        is_last_factor: false,
        can_enroll: true,
        has_password: true,
        sso_linked: false,
      }),
    getOauthStatus: () => Promise.resolve({ providers: [] }),
    updateProfile: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock("../api/modules/preferences", () => ({
  preferencesApi: { setLocale: vi.fn() },
}));

vi.mock("./ThemeSwitcher", () => ({ default: () => null }));
vi.mock("./PaletteSwitcher", () => ({ default: () => null }));

vi.mock("../pages/Admin/Users/ProfileAvatar", () => ({
  ProfileAvatar: () => <span data-testid="profile-avatar" />,
  ProfileAvatarPicker: () => <div data-testid="avatar-picker" />,
}));

import AvatarDropdown from "./AvatarDropdown";

const user = {
  id: 1,
  username: "ada",
  role: "user",
  display_name: "Ada",
  locale: "zh",
};

async function openSettings() {
  const view = userEvent.setup();
  render(<AvatarDropdown user={user} placement="sidebar" />);
  await view.click(screen.getByRole("button", { name: /Ada/ }));
  await view.click(screen.getByRole("button", { name: "account.settings" }));
  return view;
}

describe("AvatarDropdown token usage entry", () => {
  beforeEach(() => {
    navigateMock.mockClear();
  });

  it("opens token usage from the account menu", async () => {
    const view = userEvent.setup();
    render(
      <AvatarDropdown
        user={{ ...user, permissions: ["token_usage"] }}
        placement="sidebar"
      />,
    );

    await view.click(screen.getByRole("button", { name: /Ada/ }));
    await view.click(screen.getByRole("button", { name: "nav.tokenUsage" }));

    expect(navigateMock).toHaveBeenCalledWith("/token-usage");
  });

  it("hides the entry without the token usage permission", async () => {
    const view = userEvent.setup();
    render(<AvatarDropdown user={user} placement="sidebar" />);

    await view.click(screen.getByRole("button", { name: /Ada/ }));

    expect(
      screen.queryByRole("button", { name: "nav.tokenUsage" }),
    ).not.toBeInTheDocument();
  });
});

describe("AvatarDropdown page layout switch", () => {
  beforeEach(() => {
    layoutModeMock.setLayoutMode.mockClear();
  });

  it("sits directly below appearance and switches the mode", async () => {
    const view = userEvent.setup();
    render(<AvatarDropdown user={user} placement="sidebar" />);
    await view.click(screen.getByRole("button", { name: /Ada/ }));

    const appearance = screen.getByText("account.appearance");
    const layout = screen.getByText("account.layoutMode");
    expect(
      appearance.compareDocumentPosition(layout) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "account.layoutClassic" }),
    ).toHaveAttribute("aria-pressed", "true");

    await view.click(
      screen.getByRole("button", { name: "account.layoutMinimal" }),
    );
    expect(layoutModeMock.setLayoutMode).toHaveBeenCalledWith("minimal");
  });

  it("is no longer repeated inside personal settings", async () => {
    await openSettings();
    expect(
      screen.queryByText("account.layoutModeHint"),
    ).not.toBeInTheDocument();
  });
});

describe("AvatarDropdown personal settings", () => {
  it("puts save and cancel in the drawer footer", async () => {
    await openSettings();

    const cancel = await screen.findByRole("button", { name: "common.cancel" });
    const save = screen.getByRole("button", { name: "common.save" });
    const footer = cancel.closest(".ant-drawer-footer");
    expect(footer).toContainElement(save);
    expect(
      screen.queryByRole("button", { name: "account.saveDisplayName" }),
    ).not.toBeInTheDocument();
  });

  it("shows display name, login name, and role on one line without a duplicate avatar", async () => {
    await openSettings();

    const identity = await waitFor(() => {
      const handle = screen.getByText("@ada");
      const row = handle.parentElement;
      expect(row).toBeTruthy();
      return row as HTMLElement;
    });

    expect(identity.textContent).toMatch(
      /Ada[\s\S]*@ada[\s\S]*account\.roleUser/,
    );
    expect(identity.querySelector("[data-testid='profile-avatar']")).toBeNull();
    expect(screen.getByTestId("avatar-picker")).toBeInTheDocument();
  });

  it("opens account security with the password form in one drawer", async () => {
    const view = userEvent.setup();
    render(<AvatarDropdown user={user} placement="sidebar" />);

    await view.click(screen.getByRole("button", { name: /Ada/ }));
    expect(
      screen.queryByRole("button", { name: "account.changePassword" }),
    ).not.toBeInTheDocument();
    await view.click(screen.getByRole("button", { name: "account.security" }));

    // The drawer re-renders when MFA status resolves, so wait for the text
    // instead of asserting on a node captured before that update.
    await screen.findByText("account.currentPassword");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "account.changePassword" }),
      ).toBeInTheDocument(),
    );
    expect(
      document.querySelector(".ant-drawer-right, .octop-drawer-right"),
    ).toBeTruthy();
  });
});
