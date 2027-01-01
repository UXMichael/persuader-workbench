import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FLOW_STEP, flowPath } from "./flow.ts";
import {
  Approval,
  arrangeFlow,
  axisSteps,
  Badge,
  BarChart,
  BottomPanel,
  Button,
  CopyButton,
  Drawer,
  Entry,
  EntryList,
  ErrorSummary,
  Field,
  FileDrop,
  FlowChart,
  FormCard,
  Input,
  KanbanBoard,
  SummaryCard,
  LabelsProvider,
  MarkdownEditor,
  matchingOptions,
  Meter,
  LanguageSelect,
  NavBar,
  ChoiceCards,
  Segment,
  SideNav,
  SidePanel,
  Stepper,
  TabPanel,
  Tabs,
  TaskList,
  TeamChart,
  Thinking,
  Timeline,
  TimelineEntry,
  TodoList,
  DataTable,
  IconToggle,
  ShareBar,
  StarIcon,
  TrashIcon,
  Typeahead,
  WeekdayPicker,
} from "../index.ts";

afterEach(cleanup);
const user = userEvent.setup();
const byName = (name: string) => screen.getByRole("button", { name });

test("a button submits a form only on request", () => {
  render(<Button>Go</Button>);
  expect(byName("Go").getAttribute("type")).toBe("button");
});

test("a meter says how full it is and warns near the end", () => {
  const meter = (value: number) => <Meter label="Context" value={value} max={200} text={`${value} of 200`} />;
  const { container, rerender } = render(meter(20));
  const bar = screen.getByRole("meter", { name: "Context" });
  expect(bar.getAttribute("aria-valuetext")).toBe("20 of 200");
  const tone = () => container.querySelector(".g-meter")!.className;
  expect(tone()).toBe("g-meter");
  rerender(meter(150));
  expect(tone()).toContain("g-meter--warning");
  rerender(meter(230));
  expect(tone()).toContain("g-meter--danger");
  expect(bar.getAttribute("aria-valuenow")).toBe("200");
});

test("an error replaces the hint and belongs to the control", () => {
  const field = (error?: string) => (
    <Field label="Port" hint="From 1" error={error}>
      {(control) => <Input {...control} />}
    </Field>
  );
  const { rerender } = render(field());
  const input = screen.getByLabelText("Port");
  const description = () => document.getElementById(input.getAttribute("aria-describedby")!);
  expect(description()?.textContent).toBe("From 1");
  expect(input.hasAttribute("aria-invalid")).toBe(false);
  rerender(field("No number"));
  expect(description()?.textContent).toBe("No number");
  expect(input.getAttribute("aria-invalid")).toBe("true");
});

test("segment and navigation report the chosen value", async () => {
  const choose = vi.fn();
  const items = [
    { value: 1, label: "One" },
    { value: 2, label: "Two" },
  ];
  const { unmount } = render(<Segment label="View" options={items} value={1} onChange={choose} />);
  expect(byName("One").getAttribute("aria-pressed")).toBe("true");
  await user.click(byName("Two"));
  expect(choose).toHaveBeenLastCalledWith(2);
  unmount();

  const more = [...items, { value: 3, label: "Three", href: "#three" }];
  render(<NavBar brand="App" label="Main" items={more} value={3} onChange={choose} />);
  expect(screen.getByRole("link", { name: "Three" }).getAttribute("aria-current")).toBe("page");
  await user.click(byName("One"));
  expect(choose).toHaveBeenLastCalledWith(1);
});

test("the stepper only goes back", async () => {
  const select = vi.fn();
  render(<Stepper steps={["A", "B", "C"]} current={1} onSelect={select} />);
  const [first, second, third] = screen.getAllByRole<HTMLButtonElement>("button");
  expect(second!.getAttribute("aria-current")).toBe("step");
  expect(third!.disabled).toBe(true);
  await user.click(first!);
  expect(select).toHaveBeenCalledWith(0);
});

test("a collapsed side panel keeps its content and takes other labels", async () => {
  const toggle = vi.fn();
  render(
    <SidePanel title="Projekt" collapsed onToggle={toggle} labels={{ toggle: "Seitenleiste" }}>
      <input defaultValue="kept" />
    </SidePanel>,
  );
  const button = byName("Seitenleiste");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  const body = document.getElementById(button.getAttribute("aria-controls")!)!;
  expect(body.hidden).toBe(true);
  expect(body.querySelector("input")!.value).toBe("kept");
  await user.click(button);
  expect(toggle).toHaveBeenCalled();
});

test("options that start with the text come first", () => {
  const options = ["my gpt", "gpt-4", "llama"].map((label) => ({ value: label, label }));
  expect(matchingOptions(options, "gpt").map(({ label }) => label)).toEqual(["gpt-4", "my gpt"]);
});

test("the typeahead keeps the old value for unknown text", async () => {
  const change = vi.fn();
  render(
    <Typeahead
      id="t"
      options={[{ value: "a", label: "Alpha" }]}
      value="a"
      onChange={change}
      labels={{ noMatch: "Kein Treffer" }}
    />,
  );
  const input = screen.getByRole<HTMLInputElement>("combobox");
  await user.type(input, "zzz");
  expect(screen.getByText("Kein Treffer")).toBeTruthy();
  await user.tab();
  expect(input.value).toBe("Alpha");
  expect(change).not.toHaveBeenCalled();
});

test("a typeahead without a visible label has a name and shows the whole value", () => {
  render(<Typeahead quiet id="t" label="Model" options={[{ value: "a", label: "Alpha" }]} value="a" onChange={() => {}} />);
  expect(screen.getByRole("combobox", { name: "Model" }).title).toBe("Model: Alpha");
});

test("the error summary names the first fields and leads to them", async () => {
  const select = vi.fn();
  const items = ["Port", "Name", "Region"].map((label) => ({ id: label, label }));
  const { rerender } = render(<ErrorSummary items={items} max={2} onSelect={select} />);
  expect(screen.getByRole("status").textContent).toContain("3 fields need attention:");
  expect(screen.getByText("and 1 more")).toBeTruthy();
  await user.click(byName("Name"));
  expect(select).toHaveBeenCalledWith("Name");
  rerender(<ErrorSummary items={[]} onSelect={select} />);
  expect(screen.getByRole("status").textContent).toBe("");
});

test("the side navigation counts the mistakes of a section", () => {
  const items = [
    { value: "a", label: "A", errors: 2 },
    { value: "b", label: "B", errors: 0 },
  ];
  render(<SideNav items={items} value="a" onChange={() => {}} />);
  expect(screen.getAllByRole("img").map((count) => count.getAttribute("aria-label"))).toEqual(["2 errors"]);
});

test("the side navigation names the topics of its sections", () => {
  const items = [
    { value: "a", label: "A", group: "One" },
    { value: "b", label: "B", group: "One" },
    { value: "c", label: "C", group: "Two" },
  ];
  render(<SideNav items={items} value="a" onChange={() => {}} />);
  expect(screen.getByRole("list", { name: "One" }).textContent).toBe("AB");
  expect(screen.getByRole("list", { name: "Two" }).textContent).toBe("C");
});

test("tabs are changed with the arrow keys and keep hidden content", async () => {
  function Example() {
    const [tab, setTab] = useState("a");
    const items = ["a", "b", "c"].map((value) => ({ value, label: value, count: value === "a" ? 2 : 0 }));
    return (
      <>
        <Tabs id="t" label="View" items={items} value={tab} onChange={setTab} />
        {items.map(({ value }) => (
          <TabPanel key={value} tabs="t" value={value} current={tab}>
            <input defaultValue={value} />
          </TabPanel>
        ))}
      </>
    );
  }
  render(<Example />);
  const shown = () => screen.getByRole("tabpanel");
  expect(shown().getAttribute("aria-labelledby")).toBe(screen.getByRole("tab", { name: "a 2" }).id);
  await user.type(within(shown()).getByRole("textbox"), "x");
  await user.click(screen.getByRole("tab", { name: "a 2" }));
  await user.keyboard("{ArrowLeft}");
  const last = screen.getByRole("tab", { selected: true });
  expect(last.textContent).toBe("c");
  expect(document.activeElement).toBe(last);
  await user.keyboard("{Home}");
  expect(within(shown()).getByRole<HTMLInputElement>("textbox").value).toBe("ax");
});

test("a sortable header tells its order and asks for the other one", async () => {
  const sort = vi.fn();
  const columns = [
    { key: "a", header: "Name", sortable: true, cell: () => "x" },
    { key: "b", header: "State", cell: () => "y" },
  ];
  const table = (descending: boolean) => (
    <DataTable
      label="t"
      columns={columns}
      rows={[1]}
      rowKey={(row) => row}
      sorting={{ key: "a", descending }}
      onSort={sort}
    />
  );
  const { rerender } = render(table(false));
  await user.click(byName("Name"));
  expect(sort).toHaveBeenLastCalledWith({ key: "a", descending: true });
  rerender(table(true));
  expect(screen.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort")).toBe("descending");
  expect(screen.queryByRole("button", { name: "State" })).toBeNull();
});

test("an icon toggle tells its state", async () => {
  const change = vi.fn();
  render(<IconToggle label="Favorite" pressed icon={<StarIcon />} onChange={change} />);
  expect(byName("Favorite").getAttribute("aria-pressed")).toBe("true");
  await user.click(byName("Favorite"));
  expect(change).toHaveBeenCalledWith(false);
});

test("the task list groups tasks, names their state and reports the chosen one", async () => {
  const choose = vi.fn();
  const items = [
    { value: "a", label: "Fix export", detail: "task/fix", state: { label: "Working", tone: "info" as const } },
    { value: "b", label: "Docs", actions: <Button small>Close Docs</Button> },
  ];
  render(<TaskList label="Tasks" groups={[{ id: "shop", title: "shop", items }]} value="a" onChange={choose} />);
  const group = within(screen.getByRole("region", { name: "shop" }));
  expect(group.getByRole("button", { name: "Fix export Working task/fix" }).getAttribute("aria-current")).toBe("true");
  await user.click(byName("Close Docs"));
  expect(choose).not.toHaveBeenCalled();
  await user.click(byName("Docs"));
  expect(choose).toHaveBeenCalledWith("b");
});

test("a question is not answered before its buttons are armed, and takes no focus", async () => {
  const onDecide = vi.fn();
  const actions = [{ id: "yes", label: "Allow" }];
  render(<Approval label="Question" title="Go?" actions={actions} onDecide={onDecide} delay={50} />);
  const allow = screen.getByRole<HTMLButtonElement>("button", { name: "Allow" });
  expect(allow.disabled).toBe(true);
  expect(document.activeElement).toBe(document.body);
  await user.click(allow);
  expect(onDecide).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(allow.disabled).toBe(false));
  await user.click(allow);
  expect(onDecide).toHaveBeenCalledWith("yes");
});

test("the axis of a chart has round steps", () => {
  expect(axisSteps(2.86)).toEqual([0, 1, 2, 3]);
  expect(axisSteps(0.3)).toEqual([0, 0.1, 0.2, 0.3]);
  expect(axisSteps(170_000)).toEqual([0, 50_000, 100_000, 150_000, 200_000]);
  expect(axisSteps(0)).toEqual([0]);
});

test("a chart tells its values with the pointer and the keyboard", async () => {
  const bars = [1, 4, 2].map((value, index) => ({
    key: String(index),
    tick: `D${index}`,
    label: `Day ${index}`,
    value,
    details: [`${value * 10} requests`],
  }));
  const { container, rerender } = render(<BarChart label="Costs" bars={bars} format={(value) => `$${value}`} />);
  const slots = screen.getAllByRole("img");
  expect(slots[1]!.getAttribute("aria-label")).toBe("Day 1: $4, 40 requests");
  await user.tab();
  expect(document.activeElement).toBe(slots[2]);
  await user.keyboard("{ArrowLeft}");
  expect(container.querySelector(".g-tooltip")!.textContent).toContain("$4 Day 1");
  const none = bars.map((bar) => ({ ...bar, value: 0 }));
  rerender(<BarChart label="Costs" bars={none} format={String} empty="Nothing yet." />);
  expect(screen.getByText("Nothing yet.")).toBeTruthy();
});

test("steps say their state in words, not only in color", () => {
  render(
    <TodoList
      title="Steps"
      items={[
        { text: "Read", status: "done" },
        { text: "Write", status: "active" },
      ]}
    />,
  );
  expect(screen.getByText("1 of 2 done")).toBeTruthy();
  const steps = screen.getAllByRole("listitem");
  expect(steps[0]!.textContent).toBe("Done: Read");
  expect(steps[1]!.getAttribute("aria-current")).toBe("step");
});

test("the edge of a panel moves with the arrow keys, within limits", async () => {
  render(
    <BottomPanel title="Log" defaultHeight={200} minHeight={190}>
      text
    </BottomPanel>,
  );
  const edge = screen.getByRole("separator", { name: "Height" });
  edge.focus();
  await user.keyboard("{ArrowUp}");
  expect(edge.getAttribute("aria-valuenow")).toBe("224");
  await user.keyboard("{ArrowDown}{ArrowDown}");
  expect(edge.getAttribute("aria-valuenow")).toBe("190");
});

test("an entry is named by its title", () => {
  render(
    <EntryList aria-label="Printers">
      <Entry title="Office" meta="2" description="Second floor" actions={<Button small>Add</Button>} />
    </EntryList>,
  );
  const entry = within(screen.getByRole("listitem", { name: "Office" }));
  expect(entry.getByRole("button", { name: "Add" })).toBeTruthy();
});

test("a provider translates the texts of components, their own property wins", () => {
  const items = [{ id: "a", label: "A" }];
  render(
    <LabelsProvider
      value={{ thinking: { thinking: "Denkt nach" }, errorSummary: { title: (count) => `${count} Feld prüfen:` } }}
    >
      <Thinking />
      <ErrorSummary items={items} onSelect={() => {}} />
      <ErrorSummary items={items} onSelect={() => {}} labels={{ title: () => "Eigener Text" }} />
      <TodoList title="Schritte" items={[{ text: "Lesen", status: "done" }]} />
    </LabelsProvider>,
  );
  screen.getByText("Denkt nach");
  screen.getByText("1 Feld prüfen:");
  screen.getByText("Eigener Text");
  // What the provider leaves out stays English.
  screen.getByText("1 of 1 done");
});

test("the whole card of an agent chooses it, and problems are said in words", async () => {
  const onChange = vi.fn();
  render(
    <TeamChart
      label="Team"
      lead={{ id: "1", name: "boss" }}
      members={[
        {
          id: "2",
          name: "dba",
          facts: [{ label: "Tools", tags: [{ label: "db", count: 0 }, { label: "sonar", problem: "not connected" }] }],
        },
      ]}
      value="1"
      onChange={onChange}
    />,
  );
  const [lead, member] = screen.getAllByRole("button");
  expect(lead!.getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(member!);
  expect(onChange).toHaveBeenCalledWith("2");
  // The members are a list inside of the lead's entry.
  expect(lead!.closest("li")!.contains(member!)).toBe(true);
  expect(screen.getByText("db").parentElement!.textContent).toBe("db 0");
  expect(screen.getByText("sonar").parentElement!.textContent).toBe("sonar not connected");
});

test("cards of a board move with the keyboard and by dragging", async () => {
  const onChange = vi.fn();
  const onMove = vi.fn();
  const lanes = [
    { id: "todo", title: "To do", cards: [{ id: "1", title: "First" }, { id: "2", title: "Second" }, { id: "3", title: "Third" }] },
    { id: "done", title: "Done", cards: [] },
  ];
  render(<KanbanBoard label="Work" lanes={lanes} value={null} onChange={onChange} onMove={onMove} />);
  await user.click(byName("First"));
  expect(onChange).toHaveBeenCalledWith("1");
  await user.keyboard("{ArrowRight}{Alt>}{ArrowRight}{ArrowDown}{ArrowUp}{ArrowLeft}{/Alt}");
  expect(onMove.mock.calls).toEqual([
    ["1", "done", null],
    ["1", "todo", "3"],
  ]);
  screen.getByText("First is now in To do.");

  onMove.mockClear();
  const dataTransfer = { setData: () => {} };
  const done = screen.getByRole("region", { name: "Done" });
  fireEvent.drop(done, { dataTransfer });
  expect(onMove).not.toHaveBeenCalled();
  fireEvent.dragStart(byName("Second").closest("li")!, { dataTransfer });
  fireEvent.dragOver(done, { dataTransfer });
  fireEvent.drop(done, { dataTransfer });
  expect(onMove).toHaveBeenCalledWith("2", "done", null);
});

test("a drawer takes the focus, closes with Escape and gives the focus back", async () => {
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Details</Button>
        {open && (
          <Drawer title="Item" onClose={() => setOpen(false)}>
            Text
          </Drawer>
        )}
      </>
    );
  }
  render(<Page />);
  await user.click(byName("Details"));
  expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Item" }));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(byName("Details"));
});

test("a drawer leaves the focus to a field that wants it", () => {
  render(
    <Drawer title="New item" onClose={() => {}}>
      <Input autoFocus aria-label="Title" />
    </Drawer>,
  );
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Title" }));
});

test("a summary card opens with a click and names its figures", async () => {
  const onOpen = vi.fn();
  render(<SummaryCard title="Shop" detail="Team web" figures={[{ label: "Ready", value: 3 }]} onOpen={onOpen} />);
  await user.click(byName("Shop"));
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Ready").nextElementSibling!.textContent).toBe("3");
});

test("the purpose of a button is visible in its class and does not change its name", () => {
  render(
    <Button purpose="remove" variant="ghost" icon={<TrashIcon />}>
      Remove
    </Button>,
  );
  expect(screen.getByRole("button", { name: "Remove" }).className).toContain("g-btn--remove");
});

test("a loading button ignores clicks, does not submit and keeps the focus and the width", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(130);
  const click = vi.fn();
  const submit = vi.fn((event: Event) => event.preventDefault());
  const form = (state?: "loading" | "success" | "error") => (
    <form onSubmit={(event) => submit(event.nativeEvent)}>
      <Button type="submit" state={state} onClick={click}>
        Import
      </Button>
    </form>
  );
  const { rerender } = render(form());
  const button = byName("Import");
  expect(button.style.minWidth).toBe("");
  await user.click(button);
  rerender(form("loading"));
  await user.click(button);
  await user.keyboard("{Enter}");
  expect(click).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(button);
  expect(button.getAttribute("aria-busy")).toBe("true");
  expect(button.style.minWidth).toBe("130px");
  rerender(form("error"));
  await user.click(button);
  expect(click).toHaveBeenCalledTimes(2);
  expect(button.className).toContain("g-btn--error");
  rerender(form("success"));
  await user.click(button);
  expect(click).toHaveBeenCalledTimes(2);
  expect(submit).toHaveBeenCalledTimes(2);
  vi.restoreAllMocks();
});

test("a task that is worked on has the ring instead of the dot", () => {
  const items = [{ value: "a", label: "Export", state: { label: "Working", tone: "info" as const, busy: true } }];
  render(<TaskList label="Tasks" groups={[{ id: "shop", title: "shop", items }]} value={null} onChange={() => {}} />);
  expect(screen.getByText("Working").className).toBe("g-tasks__state g-tasks__state--info g-tasks__state--busy");
});

test("small is the size sm of a button", () => {
  render(<Button small>Go</Button>);
  expect(byName("Go").className).toContain("g-btn--sm");
});

test("the state of a badge brings color and icon, the word stays its text", () => {
  const { container } = render(
    <Badge state="failed" size="lg">
      failed
    </Badge>,
  );
  const badge = container.firstElementChild!;
  expect(badge.className).toBe("g-badge g-badge--danger g-badge--icon g-badge--lg");
  expect(badge.querySelector("svg")).toBeTruthy();
  expect(badge.textContent).toBe("failed");
});

test("a bar reads its parts aloud and leaves out empty ones", () => {
  const { container, rerender } = render(
    <ShareBar parts={[{ label: "Open", value: 2 }, { label: "Review", value: 0 }, { label: "Done", value: 3, tone: "ok" }]} />,
  );
  expect(screen.getByRole("img", { name: "Open 2, Done 3" })).toBeTruthy();
  rerender(<ShareBar parts={[{ label: "Open", value: 0 }]} />);
  expect(container.innerHTML).toBe("");
});

test("the language select shows the short name and offers the full ones", async () => {
  const choose = vi.fn();
  render(
    <LanguageSelect
      label="Language"
      short="EN"
      value="en"
      options={[{ value: "en", label: "English", lang: "en" }, { value: "de", label: "Deutsch", lang: "de" }]}
      onChange={choose}
    />,
  );
  screen.getByText("EN");
  const select = screen.getByRole("combobox", { name: "Language" });
  expect(screen.getByRole("option", { name: "Deutsch" }).lang).toBe("de");
  await userEvent.selectOptions(select, "Deutsch");
  expect(choose).toHaveBeenCalledWith("de");
});

const flow = {
  label: "Orders",
  steps: [
    { id: "start", title: "Start", x: 0, y: 0, point: true },
    { id: "a", title: "Check", x: 200, y: 100 },
    { id: "b", title: "Pack", x: 500, y: 100 },
  ],
  lines: [{ id: "1", from: "a", to: "b", label: "Yes" }],
  value: null,
};

test("a flow chart opens steps and lines, and shows without editing when nobody listens", async () => {
  const onChange = vi.fn();
  render(<FlowChart {...flow} onChange={onChange} />);
  await user.click(byName("Check"));
  expect(onChange).toHaveBeenLastCalledWith({ step: "a" });
  await user.click(byName("Line from Check to Pack: Yes"));
  expect(onChange).toHaveBeenLastCalledWith({ line: "1" });
  expect(screen.queryByRole("button", { name: /Draw a line/ })).toBeNull();
});

test("the plane of a flow chart takes the pointer only to move, so that a click reaches its step", () => {
  const capture = vi.fn();
  HTMLElement.prototype.setPointerCapture = capture;
  try {
    render(<FlowChart {...flow} onChange={() => {}} />);
    const step = byName("Check");
    fireEvent.pointerDown(step, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(step);
    expect(capture).not.toHaveBeenCalled();
    fireEvent.pointerMove(step, { buttons: 1, clientX: 60, clientY: 10 });
    expect(capture).not.toHaveBeenCalled();
    fireEvent.pointerDown(step, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(step, { buttons: 1, clientX: 60, clientY: 10 });
    expect(capture).toHaveBeenCalledOnce();
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, "setPointerCapture");
  }
});

test("a flow chart is drawn with the keyboard alone", async () => {
  const [onChange, onMove, onConnect, onRemove] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
  render(<FlowChart {...flow} onChange={onChange} onMove={onMove} onConnect={onConnect} onRemove={onRemove} />);
  byName("Check").focus();
  await user.keyboard("{ArrowRight}");
  expect(onMove).toHaveBeenLastCalledWith("a", 216, 100);
  await user.keyboard("{Shift>}{ArrowUp}{/Shift}");
  expect(onMove).toHaveBeenLastCalledWith("a", 200, 36);
  await user.keyboard("c");
  expect(screen.getByRole("status").textContent).toContain("from Check");
  await user.click(byName("Pack"));
  expect(onConnect).toHaveBeenCalledExactlyOnceWith("a", "b");
  expect(onChange).not.toHaveBeenCalled();
  // Nothing leads to the start, and it stays.
  byName("Pack").focus();
  await user.keyboard("c");
  await user.click(byName("Start"));
  expect(onConnect).toHaveBeenCalledOnce();
  byName("Start").focus();
  await user.keyboard("{Delete}");
  expect(onRemove).not.toHaveBeenCalled();
  byName("Pack").focus();
  await user.keyboard("{Delete}");
  expect(onRemove).toHaveBeenCalledExactlyOnceWith({ step: "b" });
});

test("a flow is put in order from left to right, also with a way back", () => {
  const steps = ["review", "docs", "code", "test", "plan"].map((id) => ({ id, x: 0, y: 0 }));
  const lines = ["plan-code", "plan-docs", "code-test", "test-review", "docs-review", "review-plan"].map((line) => {
    const [from, to] = line.split("-");
    return { from: from!, to: to! };
  });
  const places = arrangeFlow([{ id: "start", x: 0, y: 0, point: true }, ...steps], [{ from: "start", to: "plan" }, ...lines]);
  const x = (id: string) => places.get(id)!.x;
  expect([x("start"), x("plan"), x("code"), x("test"), x("review")]).toEqual(
    [x("start"), x("plan"), x("code"), x("test"), x("review")].sort((a, b) => a - b),
  );
  expect(x("docs")).toBe(x("code"));
  expect(places.get("docs")!.y).not.toBe(places.get("code")!.y);
  expect(new Set([...places.values()].map(({ x, y }) => `${x} ${y}`)).size).toBe(6);
});

test("a line back goes around a step that is below its end", () => {
  const at = (id: string, x: number, y: number) => ({ id, x, y });
  const [first, below, last] = [at("a", 100, 0), at("b", 100, 200), at("c", 500, 0)];
  const free = flowPath(last, first, [first, last]);
  expect(free.d.endsWith(`L${100 + FLOW_STEP.width / 2} ${FLOW_STEP.height}`)).toBe(true);
  const around = flowPath(last, first, [first, below, last]);
  expect(around.d.endsWith(`L100 ${FLOW_STEP.height / 2}`)).toBe(true);
  expect(around.y).toBeGreaterThan(200 + FLOW_STEP.height);
});

test("a long line back to a lower step runs below the steps, not between the rows", () => {
  const at = (id: string, x: number, y: number) => ({ id, x, y });
  const [low, last] = [at("a", 100, 120), at("c", 900, 0)];
  const long = flowPath(last, low, [low, last]);
  expect(long.back).toBe(true);
  expect(long.y).toBeGreaterThan(120 + FLOW_STEP.height);
  expect(flowPath(at("d", 100, 0), at("e", 100, 200)).back).toBe(false);
});

test("a timeline says when something is and opens it", async () => {
  const onOpen = vi.fn();
  render(
    <Timeline aria-label="Milestones">
      <TimelineEntry title="Beta" time="31 Mar" dateTime="2027-03-31" state="late" onOpen={onOpen} />
      <TimelineEntry title="Release" time="No date" />
    </Timeline>,
  );
  const entries = within(screen.getByRole("list", { name: "Milestones" })).getAllByRole("listitem");
  expect(entries[0]!.querySelector("time")!.dateTime).toBe("2027-03-31");
  expect(entries[1]!.querySelector("time")).toBeNull();
  expect(within(entries[1]!).queryByRole("button")).toBeNull();
  await user.click(byName("Beta"));
  expect(onOpen).toHaveBeenCalledOnce();
});

test("files can be dropped or chosen, but not while others are on their way", async () => {
  const take = vi.fn();
  const drop = (busy: boolean) => (
    <FileDrop busy={busy} multiple={false} onFiles={take}>
      Add
    </FileDrop>
  );
  const { container, rerender } = render(drop(false));
  const area = container.querySelector(".g-filedrop")!;
  const files = [new File(["1"], "one.txt"), new File(["2"], "two.txt")];
  fireEvent.drop(area, { dataTransfer: { types: ["text/plain"], files: [] } });
  expect(take).not.toHaveBeenCalled();
  fireEvent.drop(area, { dataTransfer: { types: ["Files"], files } });
  expect(take).toHaveBeenLastCalledWith([files[0]]);
  await user.upload(container.querySelector("input")!, files[1]!);
  expect(take).toHaveBeenLastCalledWith([files[1]]);
  rerender(drop(true));
  fireEvent.drop(area, { dataTransfer: { types: ["Files"], files } });
  expect(take).toHaveBeenCalledTimes(2);
});

test("a text is copied, or the button says that it was not", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText");
  render(
    <CopyButton text="hello" copied="Copied" failed="Not allowed">
      Copy
    </CopyButton>,
  );
  await user.click(byName("Copy"));
  expect(write).toHaveBeenCalledWith("hello");
  expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  cleanup();
  write.mockRejectedValueOnce(new Error("no"));
  render(
    <CopyButton text="hello" copied="Copied" failed="Not allowed">
      Copy
    </CopyButton>,
  );
  await user.click(byName("Copy"));
  expect(await screen.findByRole("button", { name: "Not allowed" })).toBeTruthy();
});

test("a Markdown editor shows a text first, and its buttons and keys change it", async () => {
  const user = userEvent.setup();
  function Editor({ start, readOnly }: { start: string; readOnly?: boolean }) {
    const [value, setValue] = useState(start);
    return (
      <Field label="Description">
        {(control) => (
          <MarkdownEditor
            {...control}
            readOnly={readOnly}
            value={value}
            onChange={setValue}
            preview={(text) => <em>{text}</em>}
          />
        )}
      </Field>
    );
  }
  const { rerender } = render(<Editor start="one two" />);
  const text = screen.getByLabelText<HTMLTextAreaElement>("Description");
  expect(screen.getByText("one two", { selector: "em" })).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Format" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Write" }));
  expect(screen.queryByText("one two", { selector: "em" })).toBeNull();
  text.focus();
  text.setSelectionRange(4, 7);
  await user.click(screen.getByRole("button", { name: "Bold" }));
  expect(text.value).toBe("one **two**");
  expect([text.selectionStart, text.selectionEnd]).toEqual([6, 9]);
  expect(document.activeElement).toBe(text);
  await user.keyboard("{Control>}b{/Control}");
  expect(text.value).toBe("one two");
  await user.click(screen.getByRole("button", { name: "Checklist" }));
  expect(text.value).toBe("- [ ] one two");

  rerender(<Editor key="new" start="" />);
  expect(screen.getByRole("button", { name: "Write" }).getAttribute("aria-pressed")).toBe("true");
  await user.click(screen.getByRole("button", { name: "Preview" }));
  expect(screen.getByText("Nothing is written here yet.")).toBeTruthy();

  rerender(<Editor key="read" start="done" readOnly />);
  expect(screen.getByText("done", { selector: "em" })).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

test("of cards with a choice one is chosen, by name and with its explanation", async () => {
  const onChange = vi.fn();
  const options = [
    { value: "a", title: "Empty", detail: "Nothing in it" },
    { value: "b", title: "Shop" },
    { value: "c", title: "Blog", disabled: true },
  ];
  render(<ChoiceCards label="Begin with" options={options} value="a" onChange={onChange} />);
  expect(screen.getByRole("group", { name: "Begin with" })).toBeTruthy();
  const empty = screen.getByRole("radio", { name: "Empty", description: "Nothing in it" });
  expect(empty).toHaveProperty("checked", true);
  await user.click(screen.getByText("Shop"));
  await user.click(screen.getByText("Blog"));
  expect(onChange.mock.calls).toEqual([["b"]]);
});

const FORM = [
  { type: "text", text: "Two <b>browsers</b> are left." },
  { type: "line", id: "name", label: "Name", required: true },
  { type: "number", id: "days", label: "Days", value: "3" },
  { type: "day", id: "due", label: "Due", required: true },
  { type: "check", id: "mail", label: "Send a mail" },
  { type: "choice", id: "one", label: "One of", options: [{ value: "a", label: "First" }, { value: "b", label: "Second" }] },
  { type: "choice", id: "some", label: "Some of", multiple: true, options: [{ value: "c", label: "Third" }, { value: "d", label: "Fourth" }] },
] as const;

test("a form sends its answers once all is right, and leaves out what is empty", async () => {
  const onSubmit = vi.fn();
  render(<FormCard label="Question" title="And now?" parts={FORM} onSubmit={onSubmit} delay={0} />);
  expect(screen.getByText("Two <b>browsers</b> are left.")).toBeTruthy();
  const name = screen.getByRole("textbox", { name: "Name" });
  expect(name.getAttribute("aria-invalid")).toBeNull();
  await user.click(byName("Send answer"));
  expect(onSubmit).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(name);
  expect(screen.getByRole("textbox", { name: "Name", description: "Fill this in." })).toBeTruthy();
  await user.type(name, "Web shop");
  expect(name.getAttribute("aria-invalid")).toBeNull();
  await user.clear(screen.getByLabelText("Days (optional)"));
  await user.type(screen.getByLabelText("Days (optional)"), "2.5");
  fireEvent.change(screen.getByLabelText("Due"), { target: { value: "2027-03-31" } });
  await user.click(screen.getByRole("checkbox", { name: "Fourth" }));
  await user.click(screen.getByRole("checkbox", { name: "Third" }));
  await user.click(byName("Send answer"));
  expect(onSubmit.mock.calls).toEqual([[{ name: "Web shop", days: 2.5, due: "2027-03-31", mail: false, some: ["c", "d"] }]]);
});

test("a choice in a form can be taken back unless it is needed", async () => {
  const onSubmit = vi.fn();
  const options = [{ value: "a", label: "First" }, { value: "b", label: "Second" }];
  const form = (required: boolean) => (
    <FormCard key={String(required)} label="Question" title="And now?" parts={[{ type: "choice", id: "one", label: "One of", options, required }]} onSubmit={onSubmit} delay={0} />
  );
  const { rerender } = render(form(false));
  await user.click(screen.getByRole("radio", { name: "Second" }));
  await user.click(screen.getByRole("radio", { name: "No answer" }));
  await user.click(byName("Send answer"));
  expect(onSubmit.mock.calls).toEqual([[{}]]);
  rerender(form(true));
  expect(screen.queryByRole("radio", { name: "No answer" })).toBeNull();
  await user.click(byName("Send answer"));
  expect(screen.getByRole("group", { name: "One of", description: "Choose something." })).toBeTruthy();
  await user.click(screen.getByRole("radio", { name: "Second" }));
  await user.click(byName("Send answer"));
  expect(onSubmit).toHaveBeenLastCalledWith({ one: ["b"] });
});

test("a long choice in a form is a list, and a draft goes on", async () => {
  const onDraft = vi.fn();
  const onDismiss = vi.fn();
  const options = Array.from({ length: 8 }, (_, index) => ({ value: `v${index}`, label: `Option ${index}` }));
  const parts = [{ type: "choice", id: "one", label: "One of", options, required: true }, { type: "line", id: "name", label: "Name" }] as const;
  render(<FormCard label="Question" title="And now?" parts={parts} draft={{ name: "Shop" }} onDraft={onDraft} onSubmit={() => {}} onDismiss={onDismiss} />);
  expect(screen.getByLabelText("Name (optional)")).toHaveProperty("value", "Shop");
  await user.selectOptions(screen.getByRole("combobox", { name: "One of" }), "Option 3");
  expect(onDraft).toHaveBeenLastCalledWith({ one: ["v3"], name: "Shop" });
  // A click meant for the question before must not close this one.
  expect(byName("Do not answer")).toHaveProperty("disabled", true);
  await waitFor(() => expect(byName("Do not answer")).toHaveProperty("disabled", false));
  await user.click(byName("Do not answer"));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

test("days of the week have their names and stay in order", async () => {
  const onChange = vi.fn();
  render(<WeekdayPicker label="Wiederholen" value={[3]} language="de" error="Mehr Tage" onChange={onChange} />);
  expect(screen.getByRole("group", { name: "Wiederholen", description: "Mehr Tage" })).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Mittwoch" })).toHaveProperty("checked", true);
  await user.click(screen.getByRole("checkbox", { name: "Montag" }));
  await user.click(screen.getByRole("checkbox", { name: "Mittwoch" }));
  expect(onChange.mock.calls).toEqual([[[1, 3]], [[]]]);
});
