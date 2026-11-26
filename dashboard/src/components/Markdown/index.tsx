import {
  memo,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type CSSProperties,
  type ReactNode,
  type AnchorHTMLAttributes,
  type TableHTMLAttributes,
  type ImgHTMLAttributes,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useTranslation } from "react-i18next";
import { Tooltip } from "antd";
import cx from "classnames";
import { Camera, Check, Copy, FileDown, ImageDown } from "lucide-react";
import {
  AuthFileDownloadLink,
  isAuthDownloadHref,
} from "../AuthFileDownloadLink";
import { isShellLanguage } from "../../utils/shellCodeBlock";
import { copyText } from "../../utils/copyText";
import { message } from "../../utils/antdMessage";
import {
  captureBlockAsPng,
  copyPngToClipboard,
} from "../../utils/elementImage";
import { saveBlobAsFile } from "../../utils/saveBlobAsFile";
import { svgDownloadMarkup, tableToCsv } from "./exporters";
import { loadMermaid } from "./mermaidLoader";
import { HighlightedCode } from "./syntaxHighlight";
import { useMathPlugins } from "./mathPlugins";
import { stabilizeStreamingMarkdown } from "./stabilizeStreamingMarkdown";
import styles from "./index.module.less";

/* ---- Shared toolbar for exportable blocks (code, tables, Mermaid) ---- */
function useBlockExport(baseName: string) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyImage = useCallback(
    async (element: Element, backgroundColor?: string) => {
      if (busy) return;
      setBusy(true);
      try {
        let blob: Blob;
        try {
          blob = await captureBlockAsPng(element, { backgroundColor });
        } catch {
          message.error(t("markdown.imageExportFailed"));
          return;
        }
        if (await copyPngToClipboard(blob)) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
          message.success(t("markdown.imageCopied"));
        } else {
          message.error(t("markdown.imageCopyFailed"));
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, t],
  );

  const downloadImage = useCallback(
    async (element: Element, backgroundColor?: string) => {
      if (busy) return;
      setBusy(true);
      try {
        let blob: Blob;
        try {
          blob = await captureBlockAsPng(element, { backgroundColor });
        } catch {
          message.error(t("markdown.imageExportFailed"));
          return;
        }
        try {
          await saveBlobAsFile(blob, `${baseName}.png`);
        } catch {
          message.error(t("markdown.downloadFailed"));
        }
      } finally {
        setBusy(false);
      }
    },
    [baseName, busy, t],
  );

  return { busy, copied, copyImage, downloadImage };
}

function BlockToolbar({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.blockToolbar}>
      <span className={styles.blockToolbarLabel}>{label}</span>
      <div className={styles.blockActions}>{children}</div>
    </div>
  );
}

function BlockActionButton({
  icon,
  label,
  onClick,
  disabled,
  highlight,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  highlight?: boolean;
}) {
  return (
    <Tooltip title={label} mouseEnterDelay={0.3}>
      {/* A wrapper keeps the tooltip working while the button is disabled. */}
      <span className={styles.blockActionTip}>
        <button
          type="button"
          className={cx(
            styles.blockActionBtn,
            highlight && styles.blockActionBtnActive,
          )}
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
        >
          {icon}
        </button>
      </span>
    </Tooltip>
  );
}

/** Render a block (or its source) as a PNG and copy it to the clipboard. */
function CopyImageButton({
  onClick,
  disabled,
  busy,
  copied,
}: {
  onClick: () => void;
  disabled?: boolean;
  busy: boolean;
  copied: boolean;
}) {
  const { t } = useTranslation();
  return (
    <BlockActionButton
      icon={
        copied ? (
          <Check size={14} aria-hidden />
        ) : (
          <Camera size={14} aria-hidden />
        )
      }
      label={t("markdown.copyImage")}
      onClick={onClick}
      disabled={disabled || busy}
      highlight={copied}
    />
  );
}

/** Copy the text/source of a block (code, Mermaid script, Markdown table). */
function CopySourceButton({ source }: { source: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!(await copyText(source))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <BlockActionButton
      icon={
        copied ? (
          <Check size={14} aria-hidden />
        ) : (
          <Copy size={14} aria-hidden />
        )
      }
      label={t("markdown.copySource")}
      onClick={() => void handleCopy()}
      highlight={copied}
    />
  );
}

/* ---- Fenced code block with source / screenshot copy ---- */
function CodeBlock({
  code,
  language,
  highlightLanguage,
  isDark,
  isStreaming,
  onRun,
  runDisabled,
  runDisabledTitle,
  runLabel,
}: {
  code: string;
  language: string;
  highlightLanguage: string;
  isDark: boolean;
  isStreaming: boolean;
  onRun?: (code: string) => void;
  runDisabled?: boolean;
  runDisabledTitle?: string;
  runLabel: string;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const { busy, copied, copyImage } = useBlockExport("octop-code");

  const handleCopyImage = () => {
    if (contentRef.current) void copyImage(contentRef.current);
  };

  return (
    <div className={styles.codeBlockWrapper}>
      <div className={styles.codeBlockHeader}>
        <span className={styles.codeBlockLang}>{language}</span>
        <div className={styles.codeBlockActions}>
          <ShellRunButton
            code={code}
            onRun={onRun}
            disabled={runDisabled}
            disabledTitle={runDisabledTitle}
            label={runLabel}
          />
          <CopySourceButton source={code} />
          <CopyImageButton
            onClick={handleCopyImage}
            disabled={isStreaming}
            busy={busy}
            copied={copied}
          />
        </div>
      </div>
      <div ref={contentRef}>
        <HighlightedCode
          language={highlightLanguage}
          code={code}
          isDark={isDark}
          plain={isStreaming}
        />
      </div>
    </div>
  );
}

/* ---- Mermaid block component ---- */
function MermaidBlock({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const diagramRef = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>("");
  const [error, setError] = useState(false);
  const { t } = useTranslation();
  const { busy, copied, copyImage, downloadImage } =
    useBlockExport("octop-mermaid");

  useEffect(() => {
    let cancelled = false;
    const trimmed = code.trim();
    if (!trimmed) return;

    const id = `mermaid-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const cleanup = () => {
      // mermaid.render() inserts elements into the DOM on failure;
      // aggressively remove any leftover nodes it may have created.
      document.getElementById(id)?.remove();
      document.getElementById("d" + id)?.remove();
      // Mermaid v11 may create <style> or <svg> with the generated id
      document.querySelectorAll(`[id^="${id}"]`).forEach((el) => {
        if (!containerRef.current?.contains(el)) el.remove();
      });
    };

    (async () => {
      try {
        const mermaid = await loadMermaid();

        // Validate syntax first without rendering to DOM — this avoids
        // the visible error elements that mermaid.render() creates on failure.
        await mermaid.parse(trimmed);

        // Syntax is valid — now render. We need a temporary container in
        // the DOM for mermaid to render into.
        const tempContainer = document.createElement("div");
        tempContainer.id = id;
        tempContainer.style.position = "absolute";
        tempContainer.style.left = "-9999px";
        tempContainer.style.top = "-9999px";
        tempContainer.style.visibility = "hidden";
        document.body.appendChild(tempContainer);

        const { svg: rendered } = await mermaid.render(id, trimmed);
        if (!cancelled) {
          setSvg(rendered);
          setError(false);
        }
      } catch {
        if (!cancelled) {
          setError(true);
          setSvg("");
        }
      } finally {
        cleanup();
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [code]);

  if (error) {
    return (
      <pre className={styles.codeBlock}>
        <code>{code}</code>
      </pre>
    );
  }

  if (!svg) {
    return null;
  }

  const getSvgElement = () => diagramRef.current?.querySelector("svg") ?? null;

  const handleCopyImage = () => {
    const svgElement = getSvgElement();
    // Mermaid's default theme is light, so a white matte stays legible when
    // the screenshot is pasted outside the app.
    if (svgElement) void copyImage(svgElement, "#ffffff");
  };

  const handleDownloadImage = () => {
    const svgElement = getSvgElement();
    if (svgElement) void downloadImage(svgElement, "#ffffff");
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([svgDownloadMarkup(svg)], {
      type: "image/svg+xml;charset=utf-8",
    });
    void saveBlobAsFile(blob, "octop-mermaid.svg").catch(() => {
      message.error(t("markdown.downloadFailed"));
    });
  };

  return (
    <div ref={containerRef} className={styles.mermaidBlock}>
      <BlockToolbar label={t("markdown.mermaid")}>
        <CopySourceButton source={code} />
        <CopyImageButton
          onClick={handleCopyImage}
          busy={busy}
          copied={copied}
        />
        <BlockActionButton
          icon={<ImageDown size={14} aria-hidden />}
          label={t("markdown.downloadImage")}
          onClick={handleDownloadImage}
          disabled={busy}
        />
        <BlockActionButton
          icon={<FileDown size={14} aria-hidden />}
          label={t("markdown.downloadSvg")}
          onClick={handleDownloadSvg}
          disabled={busy}
        />
      </BlockToolbar>
      <div
        ref={diagramRef}
        className={styles.mermaidCanvas}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}

/* ---- Table block with CSV / image export ---- */
function TableBlock({
  children,
  isStreaming,
  source,
  ...props
}: {
  children?: ReactNode;
  isStreaming?: boolean;
  /** Original Markdown slice, so "copy source" is lossless. */
  source?: string;
} & TableHTMLAttributes<HTMLTableElement>) {
  const tableRef = useRef<HTMLTableElement>(null);
  const { t } = useTranslation();
  const { busy, copied, copyImage, downloadImage } =
    useBlockExport("octop-table");
  const actionsDisabled = Boolean(isStreaming) || busy;

  const handleDownloadCsv = async () => {
    const table = tableRef.current;
    if (!table) return;
    // The BOM keeps Chinese/emoji cells readable when Excel opens the file.
    const blob = new Blob([`\uFEFF${tableToCsv(table)}`], {
      type: "text/csv;charset=utf-8",
    });
    try {
      await saveBlobAsFile(blob, "octop-table.csv");
    } catch {
      message.error(t("markdown.downloadFailed"));
    }
  };

  const handleCopyImage = () => {
    if (tableRef.current) void copyImage(tableRef.current);
  };

  const handleDownloadImage = () => {
    if (tableRef.current) void downloadImage(tableRef.current);
  };

  return (
    <div className={styles.tableBlock}>
      <BlockToolbar label={t("markdown.table")}>
        {source ? <CopySourceButton source={source} /> : null}
        <CopyImageButton
          onClick={handleCopyImage}
          disabled={Boolean(isStreaming)}
          busy={busy}
          copied={copied}
        />
        <BlockActionButton
          icon={<FileDown size={14} aria-hidden />}
          label={t("markdown.downloadCsv")}
          onClick={() => void handleDownloadCsv()}
          disabled={actionsDisabled}
        />
        <BlockActionButton
          icon={<ImageDown size={14} aria-hidden />}
          label={t("markdown.downloadImage")}
          onClick={handleDownloadImage}
          disabled={actionsDisabled}
        />
      </BlockToolbar>
      <div className={styles.tableWrapper}>
        <table ref={tableRef} {...props}>
          {children}
        </table>
      </div>
    </div>
  );
}

/**
 * Slice the original Markdown that produced a hast node, so "copy source"
 * preserves the author's table formatting instead of re-serializing the DOM.
 */
function nodeSource(markdown: string, node: unknown): string {
  const position = (
    node as
      | {
          position?: {
            start?: { offset?: number };
            end?: { offset?: number };
          };
        }
      | undefined
  )?.position;
  const start = position?.start?.offset;
  const end = position?.end?.offset;
  if (start == null || end == null || end <= start) return "";
  return markdown.slice(start, end).trim();
}

/**
 * Convert a file:// URI or absolute path that lives inside the agent workspace
 * to a browser-accessible URL via the /api/workspace/media endpoint.
 *
 * Examples:
 *   file:///home/wally/.octop/workspace/foo.png  → /api/workspace/media?path=foo.png
 *   /home/wally/.octop/workspace/sub/bar.jpg     → /api/workspace/media?path=sub/bar.jpg
 *
 * Paths that are already HTTP(S) or data URIs are returned unchanged.
 * Paths outside the workspace are returned unchanged (will fail to load,
 * which is the correct behaviour — we don't want to expose arbitrary files).
 */
function resolveImageSrc(src: string): string {
  if (!src) return src;
  // Already a web URL or data URI – keep as-is
  if (
    /^https?:\/\//i.test(src) ||
    src.startsWith("data:") ||
    src.startsWith("/api/")
  ) {
    return src;
  }

  let filePath = src;
  // Decode file:// URI → absolute path
  if (src.startsWith("file://")) {
    try {
      filePath = decodeURIComponent(new URL(src).pathname);
    } catch {
      filePath = src.replace(/^file:\/\//, "");
    }
  }

  // Match workspace path: ends in /.octop/workspace/<rest>
  const workspaceMatch = filePath.match(/[/\\]\.octop[/\\]workspace[/\\](.*)/);
  if (workspaceMatch) {
    const relPath = workspaceMatch[1].replace(/\\/g, "/");
    return `/api/workspace/media?path=${encodeURIComponent(relPath)}`;
  }

  return src;
}

/** Markdown image with automatic file:// → /api/workspace/media conversion and error fallback. */
function MarkdownImage({
  src,
  alt,
  ...props
}: { src?: string; alt?: string } & ImgHTMLAttributes<HTMLImageElement>) {
  const resolved = resolveImageSrc(src || "");
  const [imgSrc, setImgSrc] = useState(resolved);
  const failed = useRef(false);

  const handleError = useCallback(() => {
    if (failed.current) return;
    failed.current = true;
    // If the resolved URL also fails (e.g. image not in workspace), show alt text gracefully
    setImgSrc("");
  }, []);

  if (!imgSrc) {
    // Render a subtle placeholder instead of a broken image icon
    return (
      <span style={{ color: "var(--fn-text-tertiary, #999)", fontSize: 13 }}>
        [{alt || "image"}]
      </span>
    );
  }

  return (
    <img
      src={imgSrc}
      alt={alt}
      onError={handleError}
      style={{ maxWidth: "100%", borderRadius: 8 }}
      {...props}
    />
  );
}

function ShellRunButton({
  code,
  onRun,
  disabled,
  disabledTitle,
  label,
}: {
  code: string;
  onRun?: (code: string) => void;
  disabled?: boolean;
  disabledTitle?: string;
  label: string;
}) {
  if (!onRun) return null;
  return (
    <button
      type="button"
      className={styles.codeRunBtn}
      onClick={() => onRun(code)}
      disabled={disabled}
      title={disabled ? disabledTitle : label}
    >
      {label}
    </button>
  );
}

/* ---- Detect dark mode ---- */
function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(mql.matches);
    const handler = (e: MediaQueryListEvent) => setDark(e.matches);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);
  return dark;
}

/* ---- Main Markdown component ---- */
export interface MarkdownProps {
  content: string;
  className?: string;
  style?: CSSProperties;
  /** When true, mermaid blocks render as source code to avoid parse errors on incomplete content */
  isStreaming?: boolean;
  /** Run shell code blocks in the active terminal */
  onRunShellCommand?: (code: string) => void;
  shellCommandDisabled?: boolean;
  shellCommandDisabledTitle?: string;
  shellCommandLabel?: string;
}

const Markdown = memo(function Markdown({
  content,
  className,
  style,
  isStreaming,
  onRunShellCommand,
  shellCommandDisabled,
  shellCommandDisabledTitle,
  shellCommandLabel,
}: MarkdownProps) {
  const isDark = useIsDark();
  const { t } = useTranslation();
  const runLabel = shellCommandLabel ?? t("terminal.ai.execBtn");
  const renderContent = useMemo(
    () => (isStreaming ? stabilizeStreamingMarkdown(content) : content),
    [content, isStreaming],
  );
  const { remarkPlugins: mathRemark, rehypePlugins: mathRehype } =
    useMathPlugins(renderContent);
  const remarkPlugins = useMemo(() => [remarkGfm, ...mathRemark], [mathRemark]);
  const rehypePlugins = useMemo(() => [...mathRehype], [mathRehype]);

  return (
    <div
      className={cx(
        styles.markdownBody,
        isStreaming && styles.markdownStreaming,
        className,
      )}
      style={style}
    >
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={{
          code(
            codeProps: React.ComponentPropsWithoutRef<"code"> & {
              className?: string;
            },
          ) {
            const { className: codeClassName, children, ...props } = codeProps;
            const match = /language-(\w+)/.exec(codeClassName || "");
            const codeString = String(children).replace(/\n$/, "");

            // Mermaid blocks — show source code while streaming to avoid parse errors
            if (match && match[1] === "mermaid") {
              if (isStreaming) {
                return (
                  <CodeBlock
                    code={codeString}
                    language="mermaid"
                    highlightLanguage="text"
                    isDark={isDark}
                    isStreaming
                    runLabel={runLabel}
                  />
                );
              }
              return <MermaidBlock code={codeString} />;
            }

            // Fenced code blocks with language
            if (match) {
              return (
                <CodeBlock
                  code={codeString}
                  language={match[1]}
                  highlightLanguage={match[1]}
                  isDark={isDark}
                  isStreaming={!!isStreaming}
                  onRun={
                    isShellLanguage(match[1]) ? onRunShellCommand : undefined
                  }
                  runDisabled={shellCommandDisabled}
                  runDisabledTitle={shellCommandDisabledTitle}
                  runLabel={runLabel}
                />
              );
            }

            // Fenced code blocks without language
            if (
              "node" in props &&
              (props as Record<string, unknown>).node &&
              codeString.includes("\n")
            ) {
              return (
                <CodeBlock
                  code={codeString}
                  language="text"
                  highlightLanguage="text"
                  isDark={isDark}
                  isStreaming={!!isStreaming}
                  runLabel={runLabel}
                />
              );
            }

            // Inline code
            return (
              <code className={styles.inlineCode} {...props}>
                {children}
              </code>
            );
          },

          // Tables get a toolbar for source / CSV / screenshot export
          table({
            children,
            node,
            ...props
          }: {
            children?: ReactNode;
            node?: unknown;
          } & TableHTMLAttributes<HTMLTableElement>) {
            return (
              <TableBlock
                isStreaming={isStreaming}
                source={nodeSource(renderContent, node)}
                {...props}
              >
                {children}
              </TableBlock>
            );
          },

          // Auth-required workspace downloads use blob fetch; other links open
          // in a new tab (JWT lives in Authorization, not the browser navigation).
          a({
            children,
            href,
            ...props
          }: {
            children?: ReactNode;
            href?: string;
          } & AnchorHTMLAttributes<HTMLAnchorElement>) {
            if (isAuthDownloadHref(href)) {
              return (
                <AuthFileDownloadLink url={href!} style={{ color: "inherit" }}>
                  {children}
                </AuthFileDownloadLink>
              );
            }
            return (
              <a href={href} target="_blank" rel="noreferrer" {...props}>
                {children}
              </a>
            );
          },

          // Images: convert file:// paths to accessible HTTP URLs
          img({
            src,
            alt,
            ...props
          }: {
            src?: string;
            alt?: string;
          } & ImgHTMLAttributes<HTMLImageElement>) {
            return <MarkdownImage src={src} alt={alt} {...props} />;
          },
        }}
      >
        {renderContent}
      </ReactMarkdown>
    </div>
  );
});

export default Markdown;
