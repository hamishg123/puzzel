export function restoreAnswerInputFocus(getInput: () => HTMLInputElement | null) {
  window.setTimeout(() => {
    const input = getInput()
    if (input?.isConnected && !input.disabled) input.focus()
  }, 0)
}
