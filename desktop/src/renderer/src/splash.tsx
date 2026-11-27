import logoDarkUrl from "./assets/logo_horizontal_dark.png";
import logoWhiteUrl from "./assets/logo_horizontal_white.png";
import { LinuxWindowControls } from "./linux-window-controls";
import { mount } from "./mount";
import "./base.less";
import styles from "./splash.module.less";

/**
 * Splash of the Early Window (§4). It owns no state: the main process loads the
 * Dashboard into this same window once ``/api/health`` is green, or replaces
 * this page with the failure Result.
 *
 * A cold start can hold this page for ten seconds or more, so the lockup sits
 * above the shared loading arc. The 58px drag strip above the page comes from
 * ``base.less``.
 */
function Splash() {
  const version = new URLSearchParams(window.location.search).get("version");

  return (
    <main className={styles.splash} role="status" aria-live="polite">
      <LinuxWindowControls />
      <div className={styles.stack}>
        <div className={styles.halo} aria-hidden="true" />
        <img
          className={`${styles.logo} ${styles.logoLight}`}
          src={logoDarkUrl}
          alt="品誉 AI 专家团"
        />
        <img
          className={`${styles.logo} ${styles.logoDark}`}
          src={logoWhiteUrl}
          alt="品誉 AI 专家团"
        />
        <p className={styles.loading}>
          <span className={styles.spinner} aria-hidden="true">
            <span className={styles.track} />
            <span className={styles.ring} />
          </span>
          加载中
        </p>
      </div>
      {version ? <p className={styles.version}>{version}</p> : null}
    </main>
  );
}

mount(<Splash />);
