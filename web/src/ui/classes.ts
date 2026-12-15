// Tailwind classes for the building blocks several components share. Each
// helper returns every class its element needs. Callers add only classes
// the helper leaves unset, such as margins or grid placement, because two
// utilities for one property apply in stylesheet order, not class order.

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

// Panels group a page's content. The light theme rings them, so they stand
// off the grey page. panelFrame leaves the padding to the caller.
export const panelFrame =
  "rounded-[14px] bg-surface light:ring-1 light:ring-border max-sm:rounded-xl";
export const panel = `${panelFrame} px-5.5 py-5 max-sm:p-4.5`;

// Buttons come from UI SDK, which marks a disabled or busy one with
// data-disabled whether or not it stays focusable, so states key off that
// rather than :disabled. A busy button keeps full strength.
const pressable =
  "data-disabled:cursor-default data-disabled:not-aria-busy:opacity-50";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "danger"
  | "danger-text"
  | "ghost";
const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "border-ink bg-ink font-[550] text-on-ink hover:not-data-disabled:bg-[color-mix(in_srgb,var(--color-ink)_88%,var(--color-bg))]",
  danger:
    "border-danger bg-danger font-[550] text-on-ink hover:not-data-disabled:bg-[color-mix(in_srgb,var(--color-danger)_88%,var(--color-bg))]",
  secondary:
    "border-transparent bg-control font-medium text-text hover:not-data-disabled:bg-chip",
  "danger-text":
    "border-transparent bg-control font-medium text-danger hover:not-data-disabled:bg-chip",
  // No fill until hovered, for a second action beside a primary one.
  ghost:
    "border-transparent font-medium text-subtle hover:not-data-disabled:bg-hover hover:not-data-disabled:text-text",
};
// Phones get taller controls, so a finger hits the one it aims for.
const buttonSizes = {
  md: "h-8 gap-1.75 px-3 max-sm:h-10",
  // Beside a page heading.
  lg: "h-9 gap-1.75 px-3.5 max-sm:h-10",
  // The one action of a panel, across its width.
  wide: "h-9 w-full gap-2 px-3 max-sm:h-11",
};
export type ButtonSize = keyof typeof buttonSizes;
export const button = (variant: ButtonVariant, size: ButtonSize = "md") =>
  cx(
    "relative inline-flex items-center justify-center rounded-lg border text-[13px] whitespace-nowrap",
    pressable,
    buttonSizes[size],
    buttonVariants[variant],
  );

// A square button holding one icon. lg is the filled kind beside a page
// heading; sm sits inside a field, and on a phone an unseen margin brings
// its target to 40px.
export type IconButtonSize = "sm" | "md" | "lg";
export const iconButton = (size: IconButtonSize = "md", danger = false) =>
  cx(
    "relative inline-flex shrink-0 items-center justify-center rounded-lg",
    pressable,
    size === "sm" &&
      "size-6 text-muted hover:not-data-disabled:bg-hover max-sm:size-8 max-sm:before:absolute max-sm:before:-inset-1",
    size === "md" &&
      "size-8 text-muted hover:not-data-disabled:bg-hover max-sm:size-10",
    size === "lg" &&
      "size-9 bg-control text-subtle hover:not-data-disabled:bg-chip light:bg-surface light:ring-1 light:ring-line max-sm:size-10",
    danger
      ? "hover:not-data-disabled:text-danger"
      : "hover:not-data-disabled:text-text",
  );

// A quiet inline action. Its padding makes a phone's target 40px tall
// without moving the text.
export const textButton = cx(
  "inline-flex items-center gap-1.5 rounded-md py-1 text-[12px] whitespace-nowrap text-muted hover:not-data-disabled:text-text max-sm:-my-2 max-sm:min-h-10",
  pressable,
);

// Segmented control: the options sit in a recess and the chosen one is
// lifted. Inside a panel or a dialog the recess is the well. It scrolls
// sideways inside itself when the options do not fit.
export const segmented = (inset: boolean, fill: boolean) =>
  cx(
    "relative isolate flex max-w-full items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-[10px] p-0.75 [scrollbar-width:none]",
    inset ? "bg-well" : "bg-surface",
    fill ? "w-full" : "w-fit",
  );
// The lift the chosen option and the current navigation link share.
export const lifted =
  "bg-chip text-text light:shadow-[0_1px_2px_#0000000d] light:ring-1 light:ring-line";
// Slides behind the chosen option; it holds the lift.
export const segmentIndicator = cx(
  "absolute -z-1 top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-[7px] transition-[left,width] duration-200 ease-out not-data-visible:hidden data-[activation-direction=none]:transition-none",
  lifted,
);
export const segment = (size: "md" | "sm", fill: boolean) =>
  cx(
    "flex shrink-0 items-center gap-1.75 rounded-[7px] text-[12.5px] font-medium whitespace-nowrap text-muted hover:not-data-disabled:text-text data-checked:text-text focus-visible:-outline-offset-2 max-sm:h-10",
    pressable,
    size === "md" ? "h-7 px-2.75" : "h-6.5 px-2.25",
    fill && "flex-1 justify-center",
  );

// A text field in a recess, and the label above it.
export const fieldLabel = "mb-1.75 block text-[12px] text-subtle";
// The recess itself, for a field whose input sits beside other parts.
export const fieldBox =
  "flex h-8.5 w-full items-center rounded-lg border border-line bg-well text-[13px] text-text focus-within:border-accent has-aria-invalid:border-danger has-disabled:opacity-50 max-sm:h-10";
export const input =
  "h-8.5 w-full rounded-lg border border-line bg-well px-2.5 text-[13px] text-text placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50 aria-invalid:border-danger max-sm:h-10";
// The input inside a fieldBox, which draws the border and focus.
export const bareInput =
  "h-full w-full min-w-0 bg-transparent px-2.5 text-text outline-none placeholder:text-muted focus-visible:outline-none";
export const fieldNote = "mt-1.5 text-[12px] leading-[1.5] text-muted";
export const fieldError = "mt-1.5 text-[12px] leading-[1.5] text-danger";

// A message above or inside the content. Callers set the margin.
export const notice = ({ error = false, inset = false } = {}) =>
  cx(
    "rounded-[10px] border border-line px-3.5 py-2.75 text-[13px] leading-[1.6] wrap-anywhere",
    error ? "text-danger" : "text-subtle",
    inset ? "bg-well" : "bg-surface",
  );
// The retry button at the end of a notice. On a phone its padding makes the
// target 40px tall without moving the line.
export const noticeAction =
  "ml-2 underline underline-offset-2 max-sm:-my-2.5 max-sm:inline-block max-sm:py-2.5";

// A view's first load, centred where its content will be.
export const loading = "flex justify-center px-6.25 py-16.25 text-muted";

// Every empty list is the same quiet line, where its first row would be.
// Callers set the margin.
export const empty =
  "flex min-h-8 flex-wrap items-center gap-x-3.5 gap-y-2 text-[13px] leading-[1.6] text-muted";

// Modal dialogs, which scroll inside themselves. Fields inside use the field
// colour as their well. Centred, they fade and scale in and out; a narrow
// window holds them near the bottom, within reach of a thumb. A touch phone
// shows them as a sheet (data-presentation="sheet") that UI SDK slides, so
// its translate and transition stay unset here.
export const dialog = (width: "md" | "sm" | "xs" = "md") =>
  cx(
    "overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface px-6.5 pt-6.5 pb-6.5 text-text shadow-[0_24px_80px_#000a] outline-none [--color-well:var(--color-field)] max-sm:px-5 max-sm:pt-5 max-sm:pb-[max(20px,env(safe-area-inset-bottom))]",
    "not-data-[presentation=sheet]:inset-0 not-data-[presentation=sheet]:m-auto not-data-[presentation=sheet]:h-fit not-data-[presentation=sheet]:max-h-[calc(100dvh-48px)] not-data-[presentation=sheet]:w-[calc(100%-32px)] not-data-[presentation=sheet]:transition-[opacity,scale] not-data-[presentation=sheet]:duration-150 not-data-[presentation=sheet]:ease-out not-data-[presentation=sheet]:data-starting-style:scale-96 not-data-[presentation=sheet]:data-starting-style:opacity-0 not-data-[presentation=sheet]:data-ending-style:scale-96 not-data-[presentation=sheet]:data-ending-style:opacity-0 max-sm:not-data-[presentation=sheet]:mb-[max(16px,env(safe-area-inset-bottom))]",
    "data-[presentation=sheet]:max-h-(--available-height) data-[presentation=sheet]:w-full data-[presentation=sheet]:max-w-none data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:border-x-0 data-[presentation=sheet]:border-b-0",
    width === "md" && "max-w-[560px]",
    width === "sm" && "max-w-[480px]",
    width === "xs" && "max-w-[420px]",
  );
// The dim behind a dialog.
export const dialogBackdrop =
  "fixed inset-0 bg-[#000b] backdrop-blur-[4px] transition-opacity duration-150 ease-out data-starting-style:opacity-0 data-ending-style:opacity-0";
// The title and the close button. They stay in view while a long dialog
// scrolls, over a short fade into the content.
export const dialogHeading =
  "sticky -top-6.5 z-1 -mx-6.5 -mt-6.5 flex items-center justify-between gap-3 bg-surface px-6.5 pt-6.5 pb-2 -mb-2 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-linear-to-b after:from-surface after:to-transparent max-sm:-top-5 max-sm:-mx-5 max-sm:-mt-5 max-sm:px-5 max-sm:pt-5";
export const dialogTitle =
  "text-[21px] font-medium tracking-[-0.6px] wrap-anywhere";
// The smaller title of a confirmation or a form.
export const confirmTitle =
  "text-[17px] font-[550] tracking-[-0.3px] wrap-anywhere";
export const dialogLead = "mt-3 text-[13px] leading-[1.6] text-subtle";
// On phones the buttons share the row.
export const dialogActions = "flex justify-end gap-2 max-sm:*:flex-1";

// A value in a recess with a copy button at its end.
export const copyField =
  "flex min-w-0 items-center justify-between gap-2.5 rounded-lg border border-line bg-well py-1 pr-1 pl-3";

// The heading row of a provider's group of models or accounts.
export const groupHeading = "flex min-h-8 items-center gap-2.5";
export const groupTitle = "text-[15px] font-semibold";
export const groupCount = "text-[13px] text-muted";

// Positioned so visually hidden text in a cell scrolls with the table.
export const tableScroll = "relative overflow-x-auto";
