import { describe, expect, it, vi } from 'vitest';
import type { Key } from 'ink';
import { describeBindings, findCommand, type Command } from './commands.js';

function key(overrides: Partial<Key> = {}): Key {
  return {
    upArrow: false,
    downArrow: false,
    leftArrow: false,
    rightArrow: false,
    pageDown: false,
    pageUp: false,
    home: false,
    end: false,
    return: false,
    escape: false,
    ctrl: false,
    shift: false,
    tab: false,
    backspace: false,
    delete: false,
    meta: false,
    super: false,
    hyper: false,
    capsLock: false,
    numLock: false,
    ...overrides,
  };
}

function command(overrides: Partial<Command> = {}): Command {
  return {
    id: 'test.command',
    title: 'test',
    keys: ['x'],
    run: () => {},
    ...overrides,
  };
}

describe('findCommand', () => {
  it('returns the first command whose key matches', () => {
    const run = vi.fn();
    const commands = [
      command({ id: 'a', keys: ['q'], run }),
      command({ id: 'b', keys: ['1'] }),
    ];
    expect(findCommand(commands, 'q', key())?.id).toBe('a');
    expect(run).not.toHaveBeenCalled(); // findCommand only matches
  });

  it('returns undefined for unmatched input', () => {
    expect(findCommand([command()], 'nope', key())).toBeUndefined();
  });

  it('prefers earlier commands when keys overlap', () => {
    const commands = [
      command({ id: 'first', keys: ['q', 'w'] }),
      command({ id: 'second', keys: ['w', 'e'] }),
    ];
    expect(findCommand(commands, 'w', key())?.id).toBe('first');
  });

  it('skips commands disabled with a boolean', () => {
    const commands = [
      command({ id: 'off', keys: ['q'], enabled: false }),
      command({ id: 'on', keys: ['q'] }),
    ];
    expect(findCommand(commands, 'q', key())?.id).toBe('on');
  });

  it('skips commands whose enabled function returns false', () => {
    const commands = [
      command({ id: 'contextual', keys: ['q'], enabled: () => false }),
      command({ id: 'fallback', keys: ['q'] }),
    ];
    expect(findCommand(commands, 'q', key())?.id).toBe('fallback');
  });

  it('matches flag-based keys through the match function', () => {
    const commands = [
      command({
        id: 'arrow',
        keys: [],
        match: (_, pressed) => pressed.upArrow === true,
      }),
    ];
    expect(findCommand(commands, '', key({ upArrow: true }))?.id).toBe('arrow');
    expect(findCommand(commands, '', key())).toBeUndefined();
  });

  it('ignores meta-modified input so alt-combos never fire actions', () => {
    const commands = [command({ id: 'quit', keys: ['q'] })];
    expect(findCommand(commands, 'q', key({ meta: true }))).toBeUndefined();
  });

  it('only runs commands whose mode matches the active layer', () => {
    const commands = [
      command({ id: 'modal-cmd', keys: ['x'], mode: 'modal' }),
      command({ id: 'base-cmd', keys: ['x'], mode: 'base' }),
    ];
    expect(findCommand(commands, 'x', key(), 'base')?.id).toBe('base-cmd');
    expect(findCommand(commands, 'x', key(), 'modal')?.id).toBe('modal-cmd');
  });

  it('treats unmarked commands as base-layer only', () => {
    const commands = [command({ id: 'plain', keys: ['x'] })];
    expect(findCommand(commands, 'x', key(), 'base')?.id).toBe('plain');
    expect(findCommand(commands, 'x', key(), 'modal')).toBeUndefined();
  });
});

describe('describeBindings', () => {
  it('derives hints as key + title in registry order', () => {
    const commands = [
      command({ id: 'quit', title: 'quit', keys: ['q'] }),
      command({ id: 'open', title: 'open', keys: ['p'] }),
    ];
    expect(describeBindings(commands)).toBe('q quit · p open');
  });

  it('uses the hint override for grouped commands', () => {
    const commands = [
      command({
        id: 'tab.view',
        title: 'view',
        keys: ['1', '2', '3', '4', '5'],
        hint: '1-5 view',
      }),
    ];
    expect(describeBindings(commands)).toBe('1-5 view');
  });

  it('hides commands with hint false', () => {
    const commands = [
      command({ id: 'nav.back', title: 'back', keys: [], hint: false }),
      command({ id: 'quit', title: 'quit', keys: ['q'] }),
    ];
    expect(describeBindings(commands)).toBe('q quit');
  });

  it('skips disabled commands', () => {
    const commands = [
      command({ id: 'always', title: 'always', keys: ['q'] }),
      command({ id: 'off', title: 'off', keys: ['p'], enabled: false }),
      command({
        id: 'contextual',
        title: 'contextual',
        keys: ['r'],
        enabled: () => false,
      }),
    ];
    expect(describeBindings(commands)).toBe('q always');
  });
});
