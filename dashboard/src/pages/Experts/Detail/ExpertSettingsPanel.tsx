import { useEffect, useState } from "react";
import { Button, Card, Form, Popconfirm, Switch } from "antd";
import { useTranslation } from "react-i18next";
import { FolderOpen, Trash2 } from "lucide-react";
import { message } from "@/utils/antdMessage";

import { request } from "../../../api/request";
import { AgentAdvancedConfigFields } from "../../../components/AgentAdvancedConfigFields";
import { useAgent, type OctopAgent } from "../../../context/AgentContext";
import {
  buildAgentRuntimeRequest,
  readAgentRuntimeFormValues,
} from "../../../utils/agentRuntimeConfig";
import { expertDeleteConfirm } from "../../../utils/remoteExpert";
import styles from "./index.module.less";

interface ExpertSettingsPanelProps {
  agent: OctopAgent;
  onOpenWorkspace: () => void;
  onDeleted: () => void;
}

/**
 * Expert-level management that used to live on the card footer / standalone
 * runtime page: runtime limits, sharing, workspace and deletion.
 */
export default function ExpertSettingsPanel({
  agent,
  onOpenWorkspace,
  onDeleted,
}: ExpertSettingsPanelProps) {
  const { t } = useTranslation();
  const { refresh } = useAgent();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    form.setFieldsValue(readAgentRuntimeFormValues(agent));
  }, [agent, form]);

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      await request(`/agents/${agent.agent_id}`, {
        method: "PATCH",
        body: JSON.stringify(
          buildAgentRuntimeRequest(values, { clearMissing: true }),
        ),
      });
      await refresh({ silent: true, force: true });
      message.success(t("agentConfig.saveSuccess"));
    } catch (error) {
      if (error instanceof Error && "errorFields" in error) return;
      message.error(
        error instanceof Error ? error.message : t("agentConfig.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async (checked: boolean) => {
    setShareBusy(true);
    try {
      await request(`/agents/${agent.agent_id}`, {
        method: "PATCH",
        body: JSON.stringify({
          is_shared: checked,
          visibility: checked
            ? agent.visibility && agent.visibility !== "owner"
              ? agent.visibility
              : "all"
            : "owner",
          ...(checked && agent.visibility === "groups"
            ? { group_ids: agent.group_ids ?? [] }
            : {}),
        }),
      });
      await refresh({ silent: true, force: true });
      message.success(t("common.saveSuccess"));
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : t("experts.patchFailed"),
      );
    } finally {
      setShareBusy(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await request(`/agents/${agent.agent_id}`, { method: "DELETE" });
      message.success(t("experts.agentDeleted", { name: agent.name }));
      await refresh({ silent: true, force: true });
      onDeleted();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : t("experts.agentDeleteFailed"),
      );
    } finally {
      setDeleting(false);
    }
  };

  const deleteConfirm = expertDeleteConfirm(agent, t);

  return (
    <div className={styles.settings}>
      <Card
        size="small"
        title={t("nav.agentConfig")}
        className={styles.settingsCard}
      >
        <p className={styles.settingsHint}>{t("agentConfig.description")}</p>
        <Form form={form} layout="vertical" className={styles.settingsForm}>
          <AgentAdvancedConfigFields requireLimits />
          <Form.Item className={styles.settingsActions}>
            <Button
              onClick={() => form.setFieldsValue(readAgentRuntimeFormValues(agent))}
              disabled={saving}
              style={{ marginRight: 8 }}
            >
              {t("common.reset")}
            </Button>
            <Button
              type="primary"
              loading={saving}
              onClick={() => void handleSave()}
            >
              {t("common.save")}
            </Button>
          </Form.Item>
        </Form>
      </Card>

      <Card size="small" title={t("experts.share.toggle")} className={styles.settingsCard}>
        <p className={styles.settingsHint}>{t("experts.visibilityHint")}</p>
        <Switch
          checked={Boolean(agent.is_shared)}
          loading={shareBusy}
          onChange={(checked) => void handleShare(checked)}
        />
      </Card>

      <Card
        size="small"
        title={t("pageShell.workspace.title")}
        className={styles.settingsCard}
      >
        <Button
          icon={<FolderOpen size={14} />}
          onClick={onOpenWorkspace}
          disabled={agent.state !== "running"}
        >
          {t("pageShell.workspace.title")}
        </Button>
      </Card>

      <Card
        size="small"
        title={t("common.delete")}
        className={`${styles.settingsCard} ${styles.dangerCard}`}
      >
        <p className={styles.settingsHint}>{deleteConfirm.description}</p>
        <Popconfirm
          title={deleteConfirm.title}
          description={deleteConfirm.description}
          onConfirm={() => void handleDelete()}
          okText={t("common.delete")}
          cancelText={t("common.cancel")}
          okButtonProps={{ danger: true }}
        >
          <Button danger icon={<Trash2 size={14} />} loading={deleting}>
            {t("common.delete")}
          </Button>
        </Popconfirm>
      </Card>
    </div>
  );
}
