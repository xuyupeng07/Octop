import { Bone } from "../../Skeleton/primitives";
import styles from "./chat.module.less";

const rows = (count: number) => Array.from({ length: count }, (_, i) => i);

/**
 * `/chat` route placeholder. Mirrors the history rail + welcome + composer
 * layout, so the first paint of the chat shell does not jump when the page
 * chunk lands.
 */
export default function ChatSkeleton() {
  return (
    <div className={styles.chat}>
      <aside className={styles.rail}>
        <Bone width="100%" height={40} radius={8} className={styles.search} />
        <div className={styles.railSection}>
          <Bone width={58} height={11} radius={4} />
          <div className={styles.railRows}>
            {rows(7).map((i) => (
              <div key={i} className={styles.railRow}>
                <Bone width={14} height={14} radius={3} />
                <Bone width={i % 3 === 0 ? 110 : 84} height={11} radius={4} />
                <Bone
                  width={44}
                  height={9}
                  radius={4}
                  className={styles.pushEnd}
                />
              </div>
            ))}
          </div>
          <Bone width={82} height={10} radius={4} />
        </div>
        <div className={styles.railSection}>
          <Bone width={58} height={11} radius={4} />
          <div className={styles.expertRows}>
            {rows(4).map((i) => (
              <div key={i} className={styles.expertRow}>
                <Bone circle width={28} height={28} />
                <div className={styles.expertText}>
                  <Bone width={i % 2 ? 64 : 78} height={11} radius={4} />
                  <Bone width={i % 2 ? 92 : 110} height={9} radius={4} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <main className={styles.main}>
        <div className={styles.titleBar}>
          <Bone width={22} height={22} radius={6} />
          <Bone width={22} height={22} radius={6} />
        </div>
        <div className={styles.content}>
          <div className={styles.welcome}>
            <Bone circle width={96} height={96} />
            <Bone width={360} height={26} radius={6} />
            <Bone width={460} height={12} radius={4} />
          </div>
        </div>
        <div className={styles.composer}>
          <div className={styles.composerShell}>
            <div className={styles.composerText}>
              <Bone width={260} height={12} radius={4} />
              <Bone width={180} height={10} radius={4} />
            </div>
            <div className={styles.composerFooter}>
              <div className={styles.composerLeft}>
                <Bone circle width={28} height={28} />
                <Bone circle width={28} height={28} />
                <Bone circle width={28} height={28} />
              </div>
              <div className={styles.composerRight}>
                <Bone circle width={28} height={28} />
                <Bone width={36} height={36} radius={12} />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
