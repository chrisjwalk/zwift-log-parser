import { describe, expect, it } from 'vitest';
import {
  isModalOpen,
  popModal,
  pushModal,
  topModal,
  type ModalStack,
} from './modal-stack.js';

describe('modal stack', () => {
  it('pushes modals in order with the newest on top', () => {
    let stack: ModalStack = [];
    stack = pushModal(stack, 'confirm');
    stack = pushModal(stack, 'log-picker');
    expect(stack).toEqual(['confirm', 'log-picker']);
    expect(topModal(stack)).toBe('log-picker');
  });

  it('pops the top modal, leaving the previous one on top', () => {
    let stack: ModalStack = ['confirm', 'log-picker'];
    stack = popModal(stack);
    expect(topModal(stack)).toBe('confirm');
    stack = popModal(stack);
    expect(stack).toEqual([]);
  });

  it('popping an empty stack stays empty', () => {
    expect(popModal([])).toEqual([]);
    expect(topModal([])).toBeUndefined();
  });

  it('reports whether a modal is open anywhere in the stack', () => {
    const stack: ModalStack = ['confirm', 'log-picker'];
    expect(isModalOpen(stack, 'log-picker')).toBe(true);
    expect(isModalOpen(stack, 'confirm')).toBe(true);
    expect(isModalOpen(stack, 'help')).toBe(false);
    expect(isModalOpen([], 'log-picker')).toBe(false);
  });
});
