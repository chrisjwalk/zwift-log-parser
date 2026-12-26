import React from 'react';
import { Box, Text } from 'ink';
import type { AntDevice, PairedDevice, ZpDevice } from '@zwift-log-parser/core';
import { Section } from './Section.js';

interface DevicesPanelProps {
  devices: PairedDevice[];
  zpDevices: ZpDevice[];
  antDevices: AntDevice[];
  antRxFails: Array<{
    channel: number;
    failures: number;
    lastEventTime?: string;
  }>;
  antFetTransferFails: Array<{ time?: string }>;
  antDisconnects: Array<{ time?: string }>;
  ftmsResends: Array<{ time?: string }>;
  ftmsTrainerResets: Array<{ time?: string }>;
  ucsDisconnects: Array<{ time?: string }>;
  bleUnpairAll: Array<{ time?: string }>;
  companionApp: { attempts: number; lastEventTime?: string };
}

export function DevicesPanel(props: DevicesPanelProps) {
  const {
    devices,
    zpDevices,
    antDevices,
    antRxFails,
    antFetTransferFails,
    antDisconnects,
    ftmsResends,
    ftmsTrainerResets,
    ucsDisconnects,
    bleUnpairAll,
    companionApp,
  } = props;

  const hasData =
    devices.length > 0 ||
    zpDevices.length > 0 ||
    antDevices.length > 0 ||
    antRxFails.length > 0 ||
    antFetTransferFails.length > 0 ||
    antDisconnects.length > 0 ||
    ftmsResends.length > 0 ||
    ftmsTrainerResets.length > 0 ||
    ucsDisconnects.length > 0 ||
    bleUnpairAll.length > 0 ||
    companionApp.attempts > 0;
  if (!hasData) return null;

  const zpByModel = new Map<string, string[]>();
  for (const device of zpDevices) {
    const profiles = zpByModel.get(device.model) ?? [];
    profiles.push(device.profile);
    zpByModel.set(device.model, profiles);
  }

  const antNameOf = (channel: number): string | undefined => {
    const device = antDevices.find((d) => d.channel === channel);
    if (!device) return undefined;
    const name = device.model ?? String(device.deviceId);
    return device.profile ? `${name} (${device.profile})` : name;
  };

  return (
    <Box flexDirection="column" marginBottom={1}>
      <Section title="Devices" color="magenta" />
      {devices.map((device) => (
        <Text key={device.name}>
          {'  '}
          <Text color="white">{device.name.padEnd(24)}</Text>
          <Text color="magenta">{device.roles.join(', ')}</Text>
        </Text>
      ))}
      {[...zpByModel.entries()].map(([model, profiles]) => (
        <Text key={model}>
          {'  '}
          <Text color="white">{model.padEnd(24)}</Text>
          <Text color="cyan">{profiles.join(', ')}</Text>
        </Text>
      ))}
      {antDevices.length > 0 && (
        <>
          {antDevices.map((device) => (
            <Text key={device.channel}>
              {'  '}
              <Text color="white">
                {String(device.model ?? device.deviceId).padEnd(24)}
              </Text>
              <Text color="magenta">
                {device.profile ?? 'ANT+'} · chan {device.channel}
              </Text>
            </Text>
          ))}
        </>
      )}
      {antRxFails.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold>ANT+ radio</Text>
          {antRxFails.map((entry) => (
            <Text key={entry.channel}>
              {'  '}
              <Text color="white">
                {(antNameOf(entry.channel) ?? `chan ${entry.channel}`).padEnd(
                  24,
                )}
              </Text>
              <Text color="yellow">
                {entry.failures} Rx failures · last {entry.lastEventTime ?? '?'}
              </Text>
            </Text>
          ))}
        </Box>
      )}
      {antFetTransferFails.length > 0 && (
        <Text>
          {'  '}
          <Text color="yellow">
            {antFetTransferFails.length} missed resistance changes (ANT+ FE-C)
          </Text>
        </Text>
      )}
      {antDisconnects.length > 0 && (
        <Text>
          {'  '}
          <Text color="yellow">
            {antDisconnects.length} ANT+ re-pair events
          </Text>
        </Text>
      )}
      {ftmsTrainerResets.length > 0 && (
        <Text>
          {'  '}
          <Text color="red">
            {ftmsTrainerResets.length} FTMS trainer resets
          </Text>
        </Text>
      )}
      {ftmsResends.length > 0 && (
        <Text>
          {'  '}
          <Text color="yellow">{ftmsResends.length} FTMS resends</Text>
        </Text>
      )}
      {ucsDisconnects.length > 0 && (
        <Text>
          {'  '}
          <Text color="yellow">{ucsDisconnects.length} UCS disconnects</Text>
        </Text>
      )}
      {bleUnpairAll.length > 0 && (
        <Text>
          {'  '}
          <Text color="yellow">{bleUnpairAll.length} unpair-all events</Text>
        </Text>
      )}
      {companionApp.attempts > 0 && (
        <Text>
          {'  '}
          <Text color="magenta">
            Companion app connected {companionApp.attempts} times
          </Text>
        </Text>
      )}
    </Box>
  );
}
