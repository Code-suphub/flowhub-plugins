// WebKit can clear isComposing on the keystroke committing the candidate.
export function isComposingKey(event) {
  return event.isComposing || event.keyCode === 229 || event.key === "Process";
}
