// ---------------------------------------------------------------------------
// Modal stack — the OpenCode dialog pattern (opentui spike, #109/#110):
// modals push onto a stack, the top owns the keys, and esc closes the top.
// Pure functions so the semantics are unit-testable without a renderer.
// ---------------------------------------------------------------------------

export type ModalStack = string[];

export function pushModal(stack: ModalStack, id: string): ModalStack {
  return [...stack, id];
}

export function popModal(stack: ModalStack): ModalStack {
  return stack.slice(0, -1);
}

export function topModal(stack: ModalStack): string | undefined {
  return stack[stack.length - 1];
}

export function isModalOpen(stack: ModalStack, id: string): boolean {
  return stack.includes(id);
}
