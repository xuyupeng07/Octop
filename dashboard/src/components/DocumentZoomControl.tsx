/**
 * Zoom readout + step/reset buttons shared by every rich document preview.
 *
 * The control is presentational: the viewer owns zoom state, limits, anchoring
 * and persistence. It is rendered inline in the PDF toolbar and inside a
 * floating pill for Word / Excel / PPTX.
 */

import { Button, Tooltip } from "antd";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DOC_ZOOM_MAX,
  DOC_ZOOM_MIN,
  DOC_ZOOM_STEP,
  isDefaultDocZoom,
  snapDocZoom,
  zoomPercent,
} from "./documentZoom";
import styles from "./DocumentZoomControl.module.less";

export interface DocumentZoomControlProps {
  zoom: number;
  minZoom?: number;
  maxZoom?: number;
  step?: number;
  disabled?: boolean;
  onZoomChange: (nextZoom: number) => void;
  onReset: () => void;
}

export default function DocumentZoomControl({
  zoom,
  minZoom = DOC_ZOOM_MIN,
  maxZoom = DOC_ZOOM_MAX,
  step = DOC_ZOOM_STEP,
  disabled = false,
  onZoomChange,
  onReset,
}: DocumentZoomControlProps) {
  const { t } = useTranslation();
  const atMin = zoom <= minZoom + 0.0005;
  const atMax = zoom >= maxZoom - 0.0005;
  const atDefault = isDefaultDocZoom(zoom);

  return (
    <div
      className={styles.zoomControl}
      role="group"
      aria-label={t("workspace.zoomControls", "缩放")}
    >
      <Tooltip title={t("workspace.zoomOut", "缩小")}>
        <Button
          type="text"
          size="small"
          icon={<Minus size={14} />}
          aria-label={t("workspace.zoomOut", "缩小")}
          disabled={disabled || atMin}
          onClick={() => onZoomChange(snapDocZoom(zoom - step))}
        />
      </Tooltip>
      <Tooltip title={t("workspace.zoomHint", "双指捏合或 Ctrl/⌘ + 滚轮缩放")}>
        <span className={styles.zoomValue} aria-live="polite">
          {zoomPercent(zoom)}%
        </span>
      </Tooltip>
      <Tooltip title={t("workspace.zoomIn", "放大")}>
        <Button
          type="text"
          size="small"
          icon={<Plus size={14} />}
          aria-label={t("workspace.zoomIn", "放大")}
          disabled={disabled || atMax}
          onClick={() => onZoomChange(snapDocZoom(zoom + step))}
        />
      </Tooltip>
      <span className={styles.zoomDivider} aria-hidden />
      <Tooltip title={t("workspace.zoomReset", "重置缩放")}>
        <Button
          type="text"
          size="small"
          className={styles.zoomResetButton}
          icon={<RotateCcw size={14} />}
          aria-label={t("workspace.zoomReset", "重置缩放")}
          disabled={disabled || atDefault}
          onClick={onReset}
        >
          <span className={styles.zoomResetLabel}>
            {t("workspace.zoomResetLabel", "重置")}
          </span>
        </Button>
      </Tooltip>
    </div>
  );
}
