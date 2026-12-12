import React from 'react';
import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import type { PairedDevice } from '@zwift-log-parser/core';
import { DevicesPanel } from './DevicesPanel.js';

const emptyProps = {
  devices: [],
  zpDevices: [],
  antDevices: [],
  antRxFails: [],
  antFetTransferFails: [],
  antDisconnects: [],
  ftmsResends: [],
  ftmsTrainerResets: [],
  ucsDisconnects: [],
  bleUnpairAll: [],
  companionApp: { attempts: 0 },
};

describe('DevicesPanel', () => {
  const devices: PairedDevice[] = [
    {
      name: 'Wahoo KICKR B087',
      roles: ['Power', 'Cadence', 'Controllable Trainer'],
    },
    { name: 'Zwift Ride 3A16', roles: ['ZP User Input'] },
    { name: 'Zwift Click C865', roles: ['Virtual Shifter Input'] },
  ];

  it('renders nothing when there is no device data', () => {
    const { lastFrame } = render(<DevicesPanel {...emptyProps} />);
    const frame = lastFrame()!;
    expect(frame.trim()).toBe('');
  });

  it('renders the section header when devices are present', () => {
    const { lastFrame } = render(
      <DevicesPanel {...emptyProps} devices={devices} />,
    );
    expect(lastFrame()).toContain('Devices');
  });

  it('renders all device names', () => {
    const { lastFrame } = render(
      <DevicesPanel {...emptyProps} devices={devices} />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain('Wahoo KICKR B087');
    expect(frame).toContain('Zwift Ride 3A16');
    expect(frame).toContain('Zwift Click C865');
  });

  it('renders roles joined by comma', () => {
    const { lastFrame } = render(
      <DevicesPanel {...emptyProps} devices={devices} />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain('Power, Cadence, Controllable Trainer');
    expect(frame).toContain('ZP User Input');
    expect(frame).toContain('Virtual Shifter Input');
  });

  it('renders a single device with a single role', () => {
    const single: PairedDevice[] = [{ name: 'HR Strap 62300', roles: ['HR'] }];
    const { lastFrame } = render(
      <DevicesPanel {...emptyProps} devices={single} />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain('HR Strap 62300');
    expect(frame).toContain('HR');
  });

  it('renders ZP_OVER_IP devices with their profiles', () => {
    const { lastFrame } = render(
      <DevicesPanel
        {...emptyProps}
        zpDevices={[
          { profile: 'Power', model: 'KICKR CORE 1A2B', deviceId: 1 },
          { profile: 'Cadence', model: 'KICKR CORE 1A2B', deviceId: 1 },
        ]}
      />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain('KICKR CORE 1A2B');
    expect(frame).toContain('Power, Cadence');
  });

  it('renders ANT+ channels with names and rx failures', () => {
    const { lastFrame } = render(
      <DevicesPanel
        {...emptyProps}
        antDevices={[
          {
            channel: 1,
            deviceId: 12345,
            model: 'KICKR CORE 1A2B',
            profile: 'Power',
          },
        ]}
        antRxFails={[
          { channel: 1, failures: 42, lastEventTime: '12:00:00' },
          { channel: 2, failures: 7, lastEventTime: '12:01:00' },
        ]}
      />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain('KICKR CORE 1A2B (Power)');
    expect(frame).toContain('42 Rx failures · last 12:00:00');
    expect(frame).toContain('chan 2');
  });

  it('renders trainer and controller events', () => {
    const { lastFrame } = render(
      <DevicesPanel
        {...emptyProps}
        antFetTransferFails={[{ time: '12:00:00' }]}
        antDisconnects={[{ time: '12:00:00' }, { time: '12:01:00' }]}
        ftmsResends={[{ time: '12:00:00' }]}
        ftmsTrainerResets={[{ time: '12:02:00' }]}
        ucsDisconnects={[{ time: '12:03:00' }]}
        bleUnpairAll={[{ time: '12:04:00' }]}
        companionApp={{ attempts: 2, lastEventTime: '12:05:00' }}
      />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain('1 missed resistance changes (ANT+ FE-C)');
    expect(frame).toContain('2 ANT+ re-pair events');
    expect(frame).toContain('1 FTMS resends');
    expect(frame).toContain('1 FTMS trainer resets');
    expect(frame).toContain('1 UCS disconnects');
    expect(frame).toContain('1 unpair-all events');
    expect(frame).toContain('Companion app connected 2 times');
  });
});
