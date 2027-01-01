// What runs on runners ask the user. The questions of runs on this computer come from the application.
import { Approval, Badge, Button, CodeBlock, Entry, EntryList, Field, Notice, Textarea } from "@uxmichael/glut";
import { useState } from "react";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useKept } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useDates, useTexts } from "../texts.ts";
import { visible, visibleFile } from "../visible.ts";
import type { PermissionRequest, RunAnswer, RunQuestion } from "../workflows.ts";
import { FormQuestion } from "./FormQuestion.tsx";
import { Markdown } from "./Markdown.tsx";
import { useProposal } from "./proposal.tsx";

/** Lets a run go on after somebody has looked at it. `name` is that of the decision, for what is typed and not sent. */
export function Decide({ name, onDecide }: { name: string; onDecide: (approved: boolean, note: string) => Promise<unknown> }) {
  const t = useTexts();
  const word = useFailureText();
  const [note, setNote, forgetNote] = useKept(`note ${name}`, "");
  const [sending, setSending] = useState(false);
  const { failure, run } = useAction();
  const decide = async (approved: boolean) => {
    setSending(true);
    if (await run(() => onDecide(approved, note))) forgetNote();
    setSending(false);
  };
  return (
    <div className="p-decision p-stack">
      {failure && <Notice kind="danger" title={failure.code === "internal" ? failure.message : word(failure)} />}
      <Field label={t("runs.note")} hint={t("runs.noteHint")}>
        {(control) => (
          <Textarea
            {...control}
            rows={3}
            maxLength={20000}
            value={note}
            onChange={({ target }) => setNote(target.value)}
          />
        )}
      </Field>
      <div className="p-row">
        <Button small variant="primary" disabled={sending} onClick={() => void decide(true)}>
          {t("runs.approve")}
        </Button>
        <Button small disabled={sending || note.trim() === ""} onClick={() => void decide(false)}>
          {t("runs.giveBack")}
        </Button>
      </div>
    </div>
  );
}

/** An agent asks before it does something. Everything it sends along is shown, with invisible characters written out. */
export function PermissionQuestion(props: {
  question: PermissionRequest;
  /** The id of the chosen option, null to reject. */
  onAnswer: (option: string | null) => void;
}) {
  const { question, onAnswer } = props;
  const { title, input, content, agent, options } = question;
  const t = useTexts();
  // The first line is the question, the others say what it is about.
  const [first = "", ...about] = title.split("\n");
  const proposal = useProposal(question);
  const asked = proposal?.title ?? t("questions.tool", { tool: visible(first.replace(/^Tool call: /, "")) });
  const isEmpty = (value: unknown) =>
    value === null || value === undefined || (typeof value === "object" && Object.keys(value).length === 0);
  const details = [
    about.join("\n"),
    ...[input, content].map((value) => (isEmpty(value) ? "" : JSON.stringify(value, null, 2))),
  ].filter((text) => text.trim() !== "");
  const labelOf = ({ kind, name }: PermissionRequest["options"][number]) =>
    kind === "allow_once" ? t("questions.allow") : kind === "reject_once" ? t("questions.reject") : visible(name);
  const canReject = options.some(({ kind }) => kind.startsWith("reject"));
  return (
    <Approval
      label={t("questions.approval")}
      title={agent ? t("questions.byAgent", { agent: visible(agent), question: asked }) : asked}
      actions={[
        ...options.map((option) => ({ id: option.optionId, label: labelOf(option) })),
        ...(canReject ? [] : [{ id: "", label: t("questions.reject") }]),
      ]}
      onDecide={(id) => onAnswer(id || null)}
    >
      {proposal
        ? proposal.list
        : details.map((text, index) => (
            <CodeBlock key={index} wrap tabIndex={0} aria-label={t("questions.details")}>
              {visibleFile(text)}
            </CodeBlock>
          ))}
    </Approval>
  );
}

export interface QuestionProps {
  question: RunQuestion;
  /** After the answer, also when the server did not take it. */
  onAnswered: () => void;
}

/** One question with its answers. */
export function RunQuestionForm({ question, onAnswered }: QuestionProps) {
  const { api } = useProjects();
  const word = useFailureText();
  const { failure, run } = useAction();
  const [sending, setSending] = useState(false);
  const answer = async (answer: RunAnswer) => {
    await api.answerQuestion(question.id, answer);
    onAnswered();
  };
  if (question.kind === "approval") {
    return (
      <Decide
        name={`${question.run_id} ${question.step} ${question.round}`}
        onDecide={(approved, note) => answer({ approved, note })}
      />
    );
  }
  const send = async (sent: RunAnswer) => {
    setSending(true);
    const isDone = await run(() => answer(sent));
    if (!isDone) {
      setSending(false);
      onAnswered();
    }
    return isDone;
  };
  return (
    <div className="p-stack">
      {failure && <Notice kind="danger" title={word(failure)} />}
      {!sending &&
        (question.kind === "form" ? (
          <FormQuestion request={question.question} name={question.id} onAnswer={(values) => send({ values })} />
        ) : (
          <PermissionQuestion question={question.question} onAnswer={(option) => void send({ option })} />
        ))}
    </div>
  );
}

/** All that waits for the user, with the workflow it belongs to. */
export function QuestionList({ questions, onAnswered }: { questions: readonly RunQuestion[]; onAnswered: () => void }) {
  const { navigate } = useProjects();
  const t = useTexts();
  const formatDate = useDates();
  return (
    <EntryList cards aria-label={t("questions.title")}>
      {questions.map((question) => {
        const { id, workflow, workflow_id, run_id, project, asked_at } = question;
        return (
          <Entry
            key={id}
            kind={MARKS.workflow}
            title={workflow}
            meta={formatDate(asked_at)}
            badges={question.kind === "approval" && <Badge state="incomplete">{t("runs.state.waiting")}</Badge>}
            description={[project, question.kind === "approval" && question.question.name].filter(Boolean).join(" · ")}
            actions={
              <Button
                small
                aria-label={t("questions.openNamed", { name: workflow, date: formatDate(asked_at) })}
                onClick={() => navigate(`/workflows/${workflow_id}/runs/${run_id}`)}
              >
                {t("questions.open")}
              </Button>
            }
          >
            <div className="p-stack">
              {question.kind === "approval" && question.question.message && <Markdown text={question.question.message} />}
              <RunQuestionForm question={question} onAnswered={onAnswered} />
            </div>
          </Entry>
        );
      })}
    </EntryList>
  );
}
