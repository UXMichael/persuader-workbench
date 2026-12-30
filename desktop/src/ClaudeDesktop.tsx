// How Claude Desktop gets the boards of a server: this program is its MCP server, see src-tauri/src/mcp.rs.
import { Button, CodeBlock, CopyButton, Disclosure, Drawer, Notice } from "@uxmichael/glut";
import { useEffect, useState } from "react";
import { mcpEntry, saveMcpExtension } from "./api";
import { useTexts } from "./i18n";

export function ClaudeDesktop({ server, onClose }: { server: string; onClose: () => void }) {
  const t = useTexts();
  const [entry, setEntry] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"loading" | "success">();
  const save = async () => {
    setError(null);
    setSaving("loading");
    try {
      setSaving((await saveMcpExtension(server)) ? "success" : undefined);
    } catch (reason) {
      setSaving(undefined);
      setError(String(reason));
    }
  };
  useEffect(() => {
    let isCurrent = true;
    mcpEntry(server).then(
      (entry) => isCurrent && setEntry(entry),
      (reason) => isCurrent && setError(String(reason)),
    );
    return () => {
      isCurrent = false;
    };
  }, [server]);

  return (
    <Drawer className="p-side" title={t("server:claude.title")} onClose={onClose}>
      <div className="p-stack">
        <p className="p-muted">{t("server:claude.about")}</p>
        {error !== null && (
          <Notice kind="danger" title={t("failed")}>
            {error}
          </Notice>
        )}
        <ol className="claude-steps">
          <li>
            <p>{t("server:claude.save")}</p>
            <Button variant="primary" state={saving} onClick={() => void save()}>
              {t(saving === "success" ? "server:claude.saved" : "server:claude.saveButton")}
            </Button>
          </li>
          <li>
            <p>{t("server:claude.install")}</p>
            <p className="p-muted">{t("server:claude.installOlder")}</p>
          </li>
          <li>
            <p>{t("server:claude.assign")}</p>
            <CodeBlock wrap>{t("server:claude.example")}</CodeBlock>
          </li>
        </ol>
        {entry !== null && (
          <Disclosure summary={t("server:claude.byHand")}>
            <ol className="claude-steps">
              <li>{t("server:claude.open")}</li>
              <li>
                <p>{t("server:claude.insert")}</p>
                <CodeBlock wrap>{entry}</CodeBlock>
                <CopyButton small text={entry} copied={t("server:claude.copied")} failed={t("server:claude.notCopied")}>
                  {t("server:claude.copy")}
                </CopyButton>
                <p className="p-muted">{t("server:claude.others")}</p>
              </li>
              <li>{t("server:claude.restart")}</li>
            </ol>
          </Disclosure>
        )}
        <Notice kind="info" title={t("server:claude.rights")}>
          <p>{t("server:claude.rightsMore")}</p>
        </Notice>
      </div>
    </Drawer>
  );
}
